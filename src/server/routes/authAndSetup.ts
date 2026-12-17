import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, isSqliteMode, runInDbTransaction } from '../../db/index.ts';
import {
  attendanceEvents,
  attendanceRecords,
  companies,
  companySettings,
  departments,
  employees,
  monthlyClosings,
  permissionRequests,
  shiftAssignments,
  shifts,
  users,
} from '../../db/tables.ts';
import {
  authenticateRequest,
  isGoogleSsoEnabled,
  requireAuth,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  clearSessionCookie,
  hashSecret,
  setSessionCookie,
  signSessionToken,
  verifySecret,
} from '../security.ts';
import { revokeSessionToken, revokeUserSessions } from '../sessionStore.ts';
import {
  clearAuthTargetFailures,
  createIpRateLimiter,
  isAuthTargetThrottled,
  recordAuthTargetFailure,
} from '../rateLimit.ts';
import {
  calculateAttendanceMetrics,
  getZonedDateParts,
  resolveWorkDateForTimestamp,
  type ShiftRule,
} from '../attendanceEngine.ts';
import { ensureDefaultLeaveTypes, seedVivamusDemoData } from '../demoSeeder.ts';
import { createNotification, recordAudit } from '../audit.ts';
import { getBackupStatusSummary } from '../backupService.ts';
import { generateStandaloneLicenseKey, getOrCreateInstallationDeviceId } from '../licensing.ts';
import { evaluateGeofence, getGeofencePolicy } from '../geofence.ts';

export const authAndSetupRouter = Router();

const loginIpLimiter = createIpRateLimiter({ keyPrefix: 'login', maxRequests: 30, windowMs: 5 * 60 * 1000 });
const kioskIpLimiter = createIpRateLimiter({ keyPrefix: 'kiosk', maxRequests: 45, windowMs: 5 * 60 * 1000 });

let setupInitMutex: Promise<unknown> = Promise.resolve();

function runSerializedSetup<T>(fn: () => Promise<T>): Promise<T> {
  const next = setupInitMutex.then(fn, fn);
  setupInitMutex = next.catch(() => undefined);
  return next;
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = (err as { message?: string; code?: string; errcode?: number }).message ?? '';
  const code = (err as { code?: string }).code ?? '';
  return (
    code === '23505' ||
    code === 'SQLITE_CONSTRAINT_UNIQUE' ||
    msg.includes('UNIQUE constraint failed') ||
    msg.includes('duplicate key value')
  );
}

authAndSetupRouter.get('/health', async (_req, res) => {
  try {
    await db.select({ id: companies.id }).from(companies).limit(1);
    const backup = getBackupStatusSummary();
    res.json({
      status: 'ok',
      database: 'connected',
      databaseEngine: isSqliteMode ? 'sqlite' : 'postgresql',
      httpsEnabled: Boolean(process.env['HTTPS_CERT_PATH'] && process.env['HTTPS_KEY_PATH']),
      lanPublicUrl: process.env['LAN_PUBLIC_URL'] || null,
      uptimeSeconds: Math.round(process.uptime()),
      backupSummary: {
        totalBackups: backup.totalBackups,
        latestBackupAt: backup.latestBackup?.createdAt ?? null,
        latestIntegrityOk: backup.latestBackup?.integrityOk ?? null,
        lastAutoBackupError: backup.lastAutoBackupError,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Health check failed:', err instanceof Error ? err.message : 'db error');
    res.status(503).json({ status: 'degraded', database: 'disconnected' });
  }
});

authAndSetupRouter.get('/setup/status', async (_req, res) => {
  try {
    const companyList = await db
      .select({
        id: companies.id,
        setupCompleted: companies.setupCompleted,
      })
      .from(companies);

    const adminList = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'))
      .limit(1);

    const anyCompleted = companyList.some((c) => c.setupCompleted) || adminList.length > 0;
    res.json({
      needsSetup: !anyCompleted,
      databaseEngine: isSqliteMode ? 'sqlite' : 'postgresql',
      googleSsoEnabled: isGoogleSsoEnabled(),
    });
  } catch (err) {
    console.error('Setup status error:', err instanceof Error ? err.message : 'error');
    res.status(500).json({ error: 'Unable to check system setup status' });
  }
});

const initializeSchema = z.object({
  companyName: z.string().min(2).max(120),
  companyNameAr: z.string().max(120).optional(),
  companyEmail: z.string().email().optional().or(z.literal('')),
  companyPhone: z.string().max(40).optional(),
  companyAddress: z.string().max(240).optional(),
  timezone: z.string().min(3).max(80).default('Africa/Cairo'),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1),
  standardDailyHours: z.number().min(1).max(16).default(8),
  defaultGraceMinutes: z.number().int().min(0).max(120).default(15),
  defaultBreakMinutes: z.number().int().min(0).max(180).default(60),
  adminName: z.string().min(2).max(120),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(6).max(100),
  departmentName: z.string().min(2).max(100),
  departmentNameAr: z.string().max(100).optional(),
  departmentCode: z.string().min(2).max(20).default('GEN'),
  shiftName: z.string().min(2).max(100),
  shiftNameAr: z.string().max(100).optional(),
  shiftStartTime: z.string().regex(/^\d{2}:\d{2}$/),
  shiftEndTime: z.string().regex(/^\d{2}:\d{2}$/),
  loadDemoData: z.boolean().default(true),
});

authAndSetupRouter.post('/setup/initialize', async (req, res) => {
  try {
    const parsed = initializeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid setup payload', details: parsed.error.flatten() });
      return;
    }

    const result = await runSerializedSetup(async () => {
      const existingCompanies = await db
        .select({ id: companies.id, setupCompleted: companies.setupCompleted })
        .from(companies)
        .limit(1);

      const existingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'SUPER_ADMIN'))
        .limit(1);

      const alreadyInitialized = existingCompanies.length > 0 || existingAdmins.length > 0;
      let actorAdminId: number | null = null;
      let actorAdminName = parsed.data.adminName;

      if (alreadyInitialized) {
        const authResult = await authenticateRequest(req);
        if (!authResult.ok) {
          return {
            status: authResult.status,
            body: { error: authResult.error },
          };
        }
        if (authResult.auth.role !== 'SUPER_ADMIN') {
          await recordAudit({
            companyId: authResult.auth.companyId,
            actorUserId: authResult.auth.userId,
            actorName: authResult.auth.displayName,
            action: 'SETUP_INITIALIZE_DENIED',
            entityType: 'company',
            entityId: 'setup',
            reason: `Role ${authResult.auth.role} attempted company setup initialization`,
            ipAddress: req.ip,
          });
          return {
            status: 403,
            body: { error: 'Forbidden: Only an authenticated Super Admin can initialize another company.' },
          };
        }
        actorAdminId = authResult.auth.userId;
        actorAdminName = authResult.auth.displayName;
      }

      const d = parsed.data;
      const normalizedAdminEmail = d.adminEmail.trim().toLowerCase();

      // Prevent escalating an existing non-SUPER_ADMIN account or overwriting an existing user during setup
      const existingEmailUser = await db
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.email, normalizedAdminEmail))
        .limit(1);

      if (existingEmailUser[0]) {
        return {
          status: 409,
          body: { error: 'An account with this administrator email already exists' },
        };
      }

      const baseSlug =
        d.companyName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'vivamus';
      const slug = `${baseSlug}-${Date.now().toString(36)}`;

      const createdData = await runInDbTransaction(async () => {
        const [company] = await db
          .insert(companies)
          .values({
            name: d.companyName,
            nameAr: d.companyNameAr || d.companyName,
            slug,
            email: d.companyEmail || normalizedAdminEmail,
            phone: d.companyPhone || null,
            address: d.companyAddress || null,
            timezone: d.timezone,
            subscriptionTier: 'ENTERPRISE',
            licenseStatus: 'ACTIVE',
            setupCompleted: true,
            isDemoData: d.loadDemoData,
          })
          .returning();

        if (!company) {
          throw new Error('COMPANY_INSERT_FAILED');
        }

        const deviceId = await getOrCreateInstallationDeviceId();
        const standaloneKey = generateStandaloneLicenseKey(company.id, deviceId);
        await db
          .update(companies)
          .set({ licenseKey: standaloneKey, licenseStatus: 'ACTIVE' })
          .where(eq(companies.id, company.id));

        await db.insert(companySettings).values({
          companyId: company.id,
          workingDays: d.workingDays,
          standardDailyHours: d.standardDailyHours.toFixed(2),
          defaultGraceMinutes: d.defaultGraceMinutes,
          defaultBreakMinutes: d.defaultBreakMinutes,
        });

        await ensureDefaultLeaveTypes(company.id);

        const [dept] = await db
          .insert(departments)
          .values({
            companyId: company.id,
            name: d.departmentName,
            nameAr: d.departmentNameAr || d.departmentName,
            code: d.departmentCode.toUpperCase(),
            isDemo: false,
          })
          .returning();

        const isOvernight = d.shiftEndTime <= d.shiftStartTime;
        await db.insert(shifts).values({
          companyId: company.id,
          name: d.shiftName,
          nameAr: d.shiftNameAr || d.shiftName,
          shiftType: 'FIXED',
          startTime: d.shiftStartTime,
          endTime: d.shiftEndTime,
          isOvernight,
          breakMinutes: d.defaultBreakMinutes,
          graceMinutes: d.defaultGraceMinutes,
          expectedHours: d.standardDailyHours.toFixed(2),
          applicableDays: d.workingDays,
          color: '#2563EB',
          isDemo: false,
        });

        const [adminUser] = await db
          .insert(users)
          .values({
            uid: `admin:${company.id}:${Date.now()}`,
            companyId: company.id,
            email: normalizedAdminEmail,
            displayName: d.adminName,
            role: 'SUPER_ADMIN',
            passwordHash: hashSecret(d.adminPassword),
            isActive: true,
          })
          .returning();

        return { company, dept, adminUser };
      });

      const { company, dept, adminUser } = createdData;

      if (d.loadDemoData && adminUser) {
        await seedVivamusDemoData(company.id, adminUser.id, d.timezone);
      }

      await recordAudit({
        companyId: company.id,
        actorUserId: actorAdminId ?? adminUser?.id ?? null,
        actorName: actorAdminName,
        action: 'COMPANY_INITIALIZED',
        entityType: 'company',
        entityId: company.id,
        newValues: { name: company.name, timezone: company.timezone, department: dept?.name },
        ipAddress: req.ip,
      });

      const token = adminUser
        ? signSessionToken({
            userId: adminUser.id,
            uid: adminUser.uid,
            companyId: company.id,
            role: adminUser.role,
            employeeId: adminUser.employeeId,
          })
        : null;

      return {
        status: 201,
        token,
        body: {
          company,
          token,
          user: adminUser
            ? {
                id: adminUser.id,
                email: adminUser.email,
                displayName: adminUser.displayName,
                role: adminUser.role,
                companyId: company.id,
              }
            : null,
        },
      };
    });

    if ('token' in result && result.token && result.status === 201) {
      setSessionCookie(req, res, result.token);
    }

    res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Setup initialization error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Setup initialization failed' });
  }
});

const loginSchema = z.object({
  mode: z.enum(['employee_pin', 'email_password']),
  companyId: z.number().int().positive().optional(),
  employeeCode: z.string().min(1).max(40).optional(),
  email: z.string().email().optional(),
  secret: z.string().min(3).max(120),
});

authAndSetupRouter.post('/auth/login', loginIpLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid credentials format' });
      return;
    }

    const { mode, companyId, employeeCode, email, secret } = parsed.data;

    if (mode === 'employee_pin') {
      if (!employeeCode) {
        res.status(400).json({ error: 'Employee ID is required' });
        return;
      }

      const normalizedCode = employeeCode.trim().toUpperCase();
      const throttle = isAuthTargetThrottled(req, 'login_emp', normalizedCode);
      if (throttle.throttled) {
        res.setHeader('Retry-After', String(throttle.retryAfterSec));
        res.status(429).json({ error: 'Too many failed login attempts. Please try again later.' });
        return;
      }

      const empQuery = companyId
        ? and(eq(employees.companyId, companyId), eq(employees.employeeCode, normalizedCode))
        : eq(employees.employeeCode, normalizedCode);

      const empMatches = await db.select().from(employees).where(empQuery).limit(2);

      if (empMatches.length > 1) {
        await recordAudit({
          companyId: null,
          actorUserId: null,
          actorName: normalizedCode,
          action: 'LOGIN_FAILED_AMBIGUOUS_CODE',
          entityType: 'auth',
          entityId: normalizedCode,
          ipAddress: req.ip,
        });
        res.status(400).json({ error: 'Company context is required for this Employee ID' });
        return;
      }

      const emp = empMatches[0];
      if (!emp) {
        recordAuthTargetFailure(req, 'login_emp', normalizedCode);
        await recordAudit({
          companyId: companyId ?? null,
          actorUserId: null,
          actorName: normalizedCode,
          action: 'LOGIN_FAILED',
          entityType: 'auth',
          entityId: normalizedCode,
          newValues: { mode: 'employee_pin' },
          ipAddress: req.ip,
        });
        res.status(401).json({ error: 'Invalid Employee ID or PIN' });
        return;
      }

      const userRows = await db
        .select()
        .from(users)
        .where(and(eq(users.employeeId, emp.id), eq(users.companyId, emp.companyId)))
        .limit(1);
      let userRow = userRows[0];

      if (userRow?.lockedUntil && userRow.lockedUntil > new Date()) {
        recordAuthTargetFailure(req, 'login_emp', normalizedCode);
        res.status(429).json({ error: 'Too many failed login attempts. Please try again later.' });
        return;
      }

      const pinOk = verifySecret(secret, emp.pinHash);
      if (!pinOk) {
        recordAuthTargetFailure(req, 'login_emp', normalizedCode);
        if (userRow) {
          const attempts = userRow.failedLoginAttempts + 1;
          const lockedUntil = attempts >= 8 ? new Date(Date.now() + 15 * 60 * 1000) : null;
          await db
            .update(users)
            .set({ failedLoginAttempts: attempts, lockedUntil })
            .where(eq(users.id, userRow.id));
        }
        await recordAudit({
          companyId: emp.companyId,
          actorUserId: userRow?.id ?? null,
          actorName: emp.employeeCode,
          action: 'LOGIN_FAILED',
          entityType: 'auth',
          entityId: emp.id,
          newValues: { mode: 'employee_pin' },
          ipAddress: req.ip,
        });
        res.status(401).json({ error: 'Invalid Employee ID or PIN' });
        return;
      }

      if (emp.status !== 'ACTIVE' && emp.status !== 'ON_LEAVE') {
        res.status(403).json({ error: 'Employee account is inactive or suspended' });
        return;
      }

      if (!userRow) {
        // Provision standard EMPLOYEE portal account only when an active employee exists and PIN verified
        const [created] = await db
          .insert(users)
          .values({
            uid: `emp:${emp.companyId}:${emp.employeeCode}`,
            companyId: emp.companyId,
            email: emp.email || `${emp.employeeCode.toLowerCase()}@employee.local`,
            displayName: emp.fullName,
            role: 'EMPLOYEE',
            passwordHash: emp.pinHash,
            employeeId: emp.id,
            avatarUrl: emp.avatarUrl,
            isActive: true,
          })
          .returning();
        userRow = created;
      } else {
        await db
          .update(users)
          .set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() })
          .where(eq(users.id, userRow.id));
      }

      if (!userRow || !userRow.isActive || !userRow.companyId || !userRow.employeeId) {
        res.status(403).json({ error: 'User account is disabled or incomplete' });
        return;
      }

      clearAuthTargetFailures(req, 'login_emp', normalizedCode);

      const token = signSessionToken({
        userId: userRow.id,
        uid: userRow.uid,
        companyId: userRow.companyId,
        role: userRow.role,
        employeeId: emp.id,
      });

      setSessionCookie(req, res, token);

      await recordAudit({
        companyId: userRow.companyId,
        actorUserId: userRow.id,
        actorName: userRow.displayName,
        action: 'LOGIN_SUCCESS',
        entityType: 'auth',
        entityId: userRow.id,
        newValues: { mode: 'employee_pin', role: userRow.role },
        ipAddress: req.ip,
      });

      res.json({
        token,
        user: {
          id: userRow.id,
          email: userRow.email,
          displayName: userRow.displayName,
          role: userRow.role,
          companyId: userRow.companyId,
          employeeId: emp.id,
          avatarUrl: emp.avatarUrl,
        },
      });
      return;
    }

    // Email + Password login
    if (!email) {
      res.status(400).json({ error: 'Email is required' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const throttle = isAuthTargetThrottled(req, 'login_email', normalizedEmail);
    if (throttle.throttled) {
      res.setHeader('Retry-After', String(throttle.retryAfterSec));
      res.status(429).json({ error: 'Too many failed login attempts. Please try again later.' });
      return;
    }

    const userMatches = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(2);

    if (userMatches.length > 1) {
      recordAuthTargetFailure(req, 'login_email', normalizedEmail);
      await recordAudit({
        companyId: null,
        actorUserId: null,
        actorName: normalizedEmail,
        action: 'LOGIN_FAILED_AMBIGUOUS_EMAIL',
        entityType: 'auth',
        entityId: normalizedEmail,
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const userRow = userMatches[0];
    if (!userRow || !userRow.passwordHash) {
      recordAuthTargetFailure(req, 'login_email', normalizedEmail);
      await recordAudit({
        companyId: userRow?.companyId ?? null,
        actorUserId: userRow?.id ?? null,
        actorName: normalizedEmail,
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        entityId: normalizedEmail,
        newValues: { mode: 'email_password' },
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (userRow.lockedUntil && userRow.lockedUntil > new Date()) {
      recordAuthTargetFailure(req, 'login_email', normalizedEmail);
      res.status(429).json({ error: 'Account temporarily locked. Please try again later.' });
      return;
    }

    if (!verifySecret(secret, userRow.passwordHash)) {
      recordAuthTargetFailure(req, 'login_email', normalizedEmail);
      const attempts = userRow.failedLoginAttempts + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await db
        .update(users)
        .set({ failedLoginAttempts: attempts, lockedUntil })
        .where(eq(users.id, userRow.id));
      await recordAudit({
        companyId: userRow.companyId,
        actorUserId: userRow.id,
        actorName: userRow.email,
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        entityId: userRow.id,
        newValues: { mode: 'email_password' },
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!userRow.isActive || !userRow.companyId) {
      res.status(403).json({ error: 'Account is disabled or missing company assignment' });
      return;
    }

    if (userRow.role === 'EMPLOYEE') {
      if (!userRow.employeeId) {
        res.status(403).json({ error: 'Employee account is missing employee profile association' });
        return;
      }
      const [emp] = await db
        .select({ id: employees.id, status: employees.status })
        .from(employees)
        .where(and(eq(employees.id, userRow.employeeId), eq(employees.companyId, userRow.companyId)))
        .limit(1);
      if (!emp || emp.status === 'TERMINATED' || emp.status === 'SUSPENDED') {
        res.status(403).json({ error: 'Employee profile is inactive or suspended' });
        return;
      }
    }

    await db
      .update(users)
      .set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() })
      .where(eq(users.id, userRow.id));

    clearAuthTargetFailures(req, 'login_email', normalizedEmail);

    const token = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      companyId: userRow.companyId,
      role: userRow.role,
      employeeId: userRow.employeeId,
    });

    setSessionCookie(req, res, token);

    await recordAudit({
      companyId: userRow.companyId,
      actorUserId: userRow.id,
      actorName: userRow.displayName,
      action: 'LOGIN_SUCCESS',
      entityType: 'auth',
      entityId: userRow.id,
      newValues: { mode: 'email_password', role: userRow.role },
      ipAddress: req.ip,
    });

    res.json({
      token,
      user: {
        id: userRow.id,
        email: userRow.email,
        displayName: userRow.displayName,
        role: userRow.role,
        companyId: userRow.companyId,
        employeeId: userRow.employeeId,
        avatarUrl: userRow.avatarUrl,
      },
    });
  } catch (err) {
    console.error('Login error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Authentication failed' });
  }
});

authAndSetupRouter.post('/auth/logout', async (req, res) => {
  try {
    const authResult = await authenticateRequest(req);
    if (authResult.ok && authResult.auth.tokenJti && authResult.auth.tokenExp) {
      await revokeSessionToken(authResult.auth.tokenJti, authResult.auth.tokenExp);
      await recordAudit({
        companyId: authResult.auth.companyId,
        actorUserId: authResult.auth.userId,
        actorName: authResult.auth.displayName,
        action: 'SESSION_LOGOUT',
        entityType: 'auth',
        entityId: authResult.auth.userId,
        ipAddress: req.ip,
      });
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  } catch {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  }
});

authAndSetupRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!authCtx.companyId) {
      res.status(403).json({ error: 'Forbidden: Account has no valid company association' });
      return;
    }

    const [company] = await db.select().from(companies).where(eq(companies.id, authCtx.companyId)).limit(1);
    if (!company) {
      res.status(403).json({ error: 'Forbidden: Assigned company does not exist' });
      return;
    }

    const [settings] = await db
      .select()
      .from(companySettings)
      .where(eq(companySettings.companyId, authCtx.companyId))
      .limit(1);

    let employee = null;
    if (authCtx.employeeId) {
      const [emp] = await db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          fullNameAr: employees.fullNameAr,
          departmentId: employees.departmentId,
          positionId: employees.positionId,
          status: employees.status,
          avatarUrl: employees.avatarUrl,
          hireDate: employees.hireDate,
        })
        .from(employees)
        .where(and(eq(employees.id, authCtx.employeeId), eq(employees.companyId, authCtx.companyId)))
        .limit(1);
      employee = emp ?? null;
    }

    res.json({
      user: {
        userId: authCtx.userId,
        uid: authCtx.uid,
        email: authCtx.email,
        displayName: authCtx.displayName,
        role: authCtx.role,
        companyId: authCtx.companyId,
        employeeId: authCtx.employeeId,
        supervisorDepartmentId: authCtx.supervisorDepartmentId,
      },
      company,
      settings: settings ?? null,
      employee,
    });
  } catch (err) {
    console.error('Auth me error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Unable to load user profile' });
  }
});

const changePasswordSchema = z.object({
  currentSecret: z.string().min(3).max(120),
  newSecret: z.string().min(4).max(120),
});

authAndSetupRouter.post('/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Current credential and a new PIN/password (min 4 chars) are required' });
      return;
    }

    const { currentSecret, newSecret } = parsed.data;
    if (currentSecret === newSecret) {
      res.status(400).json({ error: 'New PIN/password must differ from your current one' });
      return;
    }

    const [userRow] = await db.select().from(users).where(eq(users.id, authCtx.userId)).limit(1);
    if (!userRow) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    if (userRow.role !== 'EMPLOYEE' && newSecret.length < 6) {
      res.status(400).json({ error: 'Administrator password must be at least 6 characters' });
      return;
    }

    let verified = userRow.passwordHash ? verifySecret(currentSecret, userRow.passwordHash) : false;
    if (!verified && userRow.employeeId && userRow.companyId) {
      const [emp] = await db
        .select({ pinHash: employees.pinHash })
        .from(employees)
        .where(and(eq(employees.id, userRow.employeeId), eq(employees.companyId, userRow.companyId)))
        .limit(1);
      if (emp?.pinHash) {
        verified = verifySecret(currentSecret, emp.pinHash);
      }
    }

    if (!verified) {
      await recordAudit({
        companyId: authCtx.companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'PASSWORD_CHANGE_FAILED',
        entityType: 'user',
        entityId: authCtx.userId,
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Current PIN or password is incorrect' });
      return;
    }

    const newHash = hashSecret(newSecret);
    await db
      .update(users)
      .set({ passwordHash: newHash })
      .where(eq(users.id, userRow.id));

    if (userRow.role === 'EMPLOYEE' && userRow.employeeId && userRow.companyId) {
      await db
        .update(employees)
        .set({ pinHash: newHash, updatedAt: new Date() })
        .where(and(eq(employees.id, userRow.employeeId), eq(employees.companyId, userRow.companyId)));
    }

    // Revoke previous sessions then mint a fresh session token so current browser stays signed in
    await revokeUserSessions(userRow.id);
    const freshToken = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      companyId: userRow.companyId,
      role: userRow.role,
      employeeId: userRow.employeeId,
    });
    setSessionCookie(req, res, freshToken);

    await recordAudit({
      companyId: authCtx.companyId,
      actorUserId: authCtx.userId,
      actorName: authCtx.displayName,
      action: 'PASSWORD_OR_PIN_CHANGED',
      entityType: 'user',
      entityId: authCtx.userId,
      newValues: { role: userRow.role, syncedEmployeePin: userRow.role === 'EMPLOYEE' && Boolean(userRow.employeeId) },
      ipAddress: req.ip,
    });

    res.json({ ok: true, token: freshToken });
  } catch (err) {
    console.error('Change password error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to update password or PIN' });
  }
});

// Shared helper to resolve active shift for an employee
export async function getActiveShiftForEmployee(companyId: number, employeeId: number): Promise<ShiftRule | null> {
  const assigns = await db
    .select()
    .from(shiftAssignments)
    .where(and(eq(shiftAssignments.companyId, companyId), eq(shiftAssignments.employeeId, employeeId)));

  const sorted = assigns.sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
  const targetShiftId = sorted[0]?.shiftId;

  const shiftRows = targetShiftId
    ? await db
        .select()
        .from(shifts)
        .where(and(eq(shifts.id, targetShiftId), eq(shifts.companyId, companyId)))
        .limit(1)
    : await db.select().from(shifts).where(eq(shifts.companyId, companyId)).limit(1);

  const s = shiftRows[0];
  if (!s) return null;

  return {
    id: s.id,
    name: s.name,
    nameAr: s.nameAr,
    shiftType: s.shiftType,
    startTime: s.startTime,
    endTime: s.endTime,
    isOvernight: s.isOvernight,
    breakMinutes: s.breakMinutes,
    graceMinutes: s.graceMinutes,
    expectedHours: Number(s.expectedHours),
    overtimeEnabled: s.overtimeEnabled,
    overtimeStartAfterMinutes: s.overtimeStartAfterMinutes,
    applicableDays: s.applicableDays,
  };
}

// Kiosk Lookup (Employee ID + PIN without opening full portal session)
const kioskLookupSchema = z.object({
  companyId: z.number().int().positive().optional(),
  employeeCode: z.string().min(1).max(40),
  pin: z.string().min(3).max(20),
});

authAndSetupRouter.post('/kiosk/lookup', kioskIpLimiter, async (req, res) => {
  try {
    const parsed = kioskLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Employee ID or PIN format' });
      return;
    }

    const code = parsed.data.employeeCode.trim().toUpperCase();
    const throttle = isAuthTargetThrottled(req, 'kiosk', code);
    if (throttle.throttled) {
      res.setHeader('Retry-After', String(throttle.retryAfterSec));
      res.status(429).json({ error: 'Too many failed kiosk attempts. Please try again later.' });
      return;
    }

    const empMatches = await db
      .select()
      .from(employees)
      .where(
        parsed.data.companyId
          ? and(eq(employees.companyId, parsed.data.companyId), eq(employees.employeeCode, code))
          : eq(employees.employeeCode, code),
      )
      .limit(2);

    if (empMatches.length > 1) {
      res.status(400).json({ error: 'Company context is required for this Employee ID' });
      return;
    }

    const emp = empMatches[0];
    if (!emp || !verifySecret(parsed.data.pin, emp.pinHash)) {
      recordAuthTargetFailure(req, 'kiosk', code);
      await recordAudit({
        companyId: emp?.companyId ?? parsed.data.companyId ?? null,
        actorUserId: null,
        actorName: code,
        action: 'KIOSK_LOOKUP_FAILED',
        entityType: 'kiosk',
        entityId: code,
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid Employee ID or PIN' });
      return;
    }

    if (emp.status !== 'ACTIVE' && emp.status !== 'ON_LEAVE') {
      res.status(403).json({ error: `Employee status is ${emp.status}. Contact HR.` });
      return;
    }

    const [settings] = await db
      .select({ kioskEnabled: companySettings.kioskEnabled })
      .from(companySettings)
      .where(eq(companySettings.companyId, emp.companyId))
      .limit(1);
    if (settings && settings.kioskEnabled === false) {
      res.status(403).json({ error: 'Kiosk terminal is disabled by company policy' });
      return;
    }

    clearAuthTargetFailures(req, 'kiosk', code);

    const [company] = await db.select().from(companies).where(eq(companies.id, emp.companyId)).limit(1);
    const timeZone = company?.timezone ?? 'Africa/Cairo';
    const shift = await getActiveShiftForEmployee(emp.companyId, emp.id);

    const now = new Date();
    const workDate = shift
      ? resolveWorkDateForTimestamp(now, shift, timeZone)
      : getZonedDateParts(now, timeZone).dateStr;

    const [todayRec] = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.companyId, emp.companyId),
          eq(attendanceRecords.employeeId, emp.id),
          eq(attendanceRecords.workDate, workDate),
        ),
      )
      .limit(1);

    res.json({
      employee: {
        id: emp.id,
        companyId: emp.companyId,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        fullNameAr: emp.fullNameAr,
        avatarUrl: emp.avatarUrl,
      },
      companyName: company?.name ?? 'Vivamus',
      companyNameAr: company?.nameAr ?? company?.name ?? 'فيفاموس',
      timezone: timeZone,
      workDate,
      shift,
      todayRecord: todayRec ?? null,
    });
  } catch (err) {
    console.error('Kiosk lookup error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to look up employee' });
  }
});

// Shared punch execution used by Kiosk, Self-Service, and Offline Sync
export async function executeAttendancePunch(params: {
  companyId: number;
  employeeId: number;
  action: 'CHECK_IN' | 'CHECK_OUT';
  timestamp: Date;
  syncSource: 'ONLINE' | 'KIOSK' | 'OFFLINE_SYNC';
  clientTxId?: string;
  actorUserId?: number | null;
  deviceInfo?: string;
  flaggedNote?: string;
}) {
  const { companyId, employeeId, action, timestamp, syncSource, clientTxId, actorUserId, deviceInfo, flaggedNote } = params;

  return await runInDbTransaction(async () => {
    if (clientTxId) {
      const existingEvent = await db
        .select()
        .from(attendanceEvents)
        .where(and(eq(attendanceEvents.clientTxId, clientTxId), eq(attendanceEvents.companyId, companyId)))
        .limit(1);
      if (existingEvent[0]) {
        const [existingRec] = existingEvent[0].attendanceRecordId
          ? await db
              .select()
              .from(attendanceRecords)
              .where(
                and(
                  eq(attendanceRecords.id, existingEvent[0].attendanceRecordId),
                  eq(attendanceRecords.companyId, companyId),
                ),
              )
              .limit(1)
          : [];
        return { deduplicated: true, record: existingRec ?? null };
      }
    }

    const [emp] = await db
      .select()
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, companyId)))
      .limit(1);

    if (!emp || (emp.status !== 'ACTIVE' && emp.status !== 'ON_LEAVE')) {
      throw new Error('EMPLOYEE_INACTIVE');
    }

    const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
    const timeZone = company?.timezone ?? 'Africa/Cairo';

    const shift = await getActiveShiftForEmployee(companyId, employeeId);
    const fallbackShift: ShiftRule = shift ?? {
      id: 0,
      name: 'Standard Shift',
      startTime: '09:00',
      endTime: '17:00',
      isOvernight: false,
      breakMinutes: 60,
      graceMinutes: 15,
      expectedHours: 7,
      overtimeEnabled: true,
      overtimeStartAfterMinutes: 30,
      applicableDays: [0, 1, 2, 3, 4],
    };

    const workDate = resolveWorkDateForTimestamp(timestamp, fallbackShift, timeZone);

    // Enforce monthly closing lock
    const [yStr, mStr] = workDate.split('-');
    const closings = await db
      .select()
      .from(monthlyClosings)
      .where(
        and(
          eq(monthlyClosings.companyId, companyId),
          eq(monthlyClosings.year, Number(yStr)),
          eq(monthlyClosings.month, Number(mStr)),
        ),
      );
    const latestClosing = closings.sort((a, b) => b.version - a.version)[0];
    if (latestClosing?.status === 'CLOSED') {
      throw new Error('MONTH_CLOSED');
    }

    const [existingRec] = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.companyId, companyId),
          eq(attendanceRecords.employeeId, employeeId),
          eq(attendanceRecords.workDate, workDate),
        ),
      )
      .limit(1);

    const perms = await db
      .select()
      .from(permissionRequests)
      .where(
        and(
          eq(permissionRequests.companyId, companyId),
          eq(permissionRequests.employeeId, employeeId),
          eq(permissionRequests.permissionDate, workDate),
          eq(permissionRequests.status, 'APPROVED'),
        ),
      );

    if (action === 'CHECK_IN') {
      if (existingRec?.checkInAt) {
        throw new Error('DUPLICATE_CHECK_IN');
      }

      const metrics = calculateAttendanceMetrics({
        workDate,
        checkInAt: timestamp,
        checkOutAt: null,
        shift: fallbackShift,
        timeZone,
        approvedPermissions: perms,
      });

      let saved: typeof attendanceRecords.$inferSelect | undefined;
      try {
        const inserted = await db
          .insert(attendanceRecords)
          .values({
            companyId,
            employeeId,
            workDate,
            shiftId: shift?.id ?? null,
            checkInAt: timestamp,
            status: metrics.status,
            lateMinutes: metrics.lateMinutes,
            syncSource,
            clientTxId: clientTxId ?? null,
            notes: flaggedNote ?? null,
          })
          .returning();
        saved = inserted[0];
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw new Error('DUPLICATE_CHECK_IN');
        }
        throw err;
      }

      await db.insert(attendanceEvents).values({
        companyId,
        attendanceRecordId: saved!.id,
        employeeId,
        eventType: 'CHECK_IN',
        eventTime: timestamp,
        updatedValue: {
          checkInAt: timestamp.toISOString(),
          status: metrics.status,
          lateMinutes: metrics.lateMinutes,
          ...(flaggedNote ? { flagged: flaggedNote } : {}),
        },
        reason: flaggedNote ?? null,
        actorUserId: actorUserId ?? null,
        deviceInfo: deviceInfo ?? syncSource,
        clientTxId: clientTxId ?? null,
      });

      if (metrics.lateMinutes > 0) {
        await createNotification({
          companyId,
          targetRole: 'HR_MANAGER',
          title: `Late arrival: ${emp.fullName}`,
          titleAr: `تأخير حضور: ${emp.fullNameAr || emp.fullName}`,
          message: `${emp.employeeCode} checked in ${metrics.lateMinutes} minutes after grace period.`,
          messageAr: `سجل الحضور متأخراً بـ ${metrics.lateMinutes} دقيقة بعد فترة السماح.`,
          category: 'ATTENDANCE',
          referenceType: 'attendance',
          referenceId: saved!.id,
        });
      }

      return { deduplicated: false, record: saved! };
    }

    // CHECK_OUT
    if (!existingRec || !existingRec.checkInAt) {
      throw new Error('NO_CHECK_IN');
    }
    if (existingRec.checkOutAt) {
      throw new Error('DUPLICATE_CHECK_OUT');
    }
    if (timestamp.getTime() < existingRec.checkInAt.getTime()) {
      throw new Error('INVALID_CHECKOUT_TIME');
    }

    const metrics = calculateAttendanceMetrics({
      workDate,
      checkInAt: existingRec.checkInAt,
      checkOutAt: timestamp,
      shift: fallbackShift,
      timeZone,
      approvedPermissions: perms,
    });

    const combinedNote = flaggedNote
      ? existingRec.notes
        ? `${existingRec.notes} | ${flaggedNote}`
        : flaggedNote
      : existingRec.notes;

    const [updated] = await db
      .update(attendanceRecords)
      .set({
        checkOutAt: timestamp,
        status: metrics.status,
        workedMinutes: metrics.workedMinutes,
        regularMinutes: metrics.regularMinutes,
        lateMinutes: metrics.lateMinutes,
        earlyLeaveMinutes: metrics.earlyLeaveMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        breakMinutes: metrics.breakMinutes,
        notes: combinedNote,
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, existingRec.id))
      .returning();

    await db.insert(attendanceEvents).values({
      companyId,
      attendanceRecordId: existingRec.id,
      employeeId,
      eventType: 'CHECK_OUT',
      eventTime: timestamp,
      updatedValue: {
        checkOutAt: timestamp.toISOString(),
        workedMinutes: metrics.workedMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        status: metrics.status,
        ...(flaggedNote ? { flagged: flaggedNote } : {}),
      },
      reason: flaggedNote ?? null,
      actorUserId: actorUserId ?? null,
      deviceInfo: deviceInfo ?? syncSource,
      clientTxId: clientTxId ?? null,
    });

    return { deduplicated: false, record: updated! };
  });
}

const kioskPunchSchema = z.object({
  companyId: z.number().int().positive().optional(),
  employeeCode: z.string().min(1).max(40),
  pin: z.string().min(3).max(20),
  action: z.enum(['CHECK_IN', 'CHECK_OUT']),
  clientTxId: z.string().max(120).optional(),
  timestampIso: z.string().datetime().optional(),
  isOfflineSync: z.boolean().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().min(0).max(50000).optional(),
});

authAndSetupRouter.post('/kiosk/punch', kioskIpLimiter, async (req, res) => {
  try {
    const parsed = kioskPunchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid punch request' });
      return;
    }

    const code = parsed.data.employeeCode.trim().toUpperCase();
    const throttle = isAuthTargetThrottled(req, 'kiosk', code);
    if (throttle.throttled) {
      res.setHeader('Retry-After', String(throttle.retryAfterSec));
      res.status(429).json({ error: 'Too many failed kiosk attempts. Please try again later.' });
      return;
    }

    const empMatches = await db
      .select()
      .from(employees)
      .where(
        parsed.data.companyId
          ? and(eq(employees.companyId, parsed.data.companyId), eq(employees.employeeCode, code))
          : eq(employees.employeeCode, code),
      )
      .limit(2);

    if (empMatches.length > 1) {
      res.status(400).json({ error: 'Company context is required for this Employee ID' });
      return;
    }

    const emp = empMatches[0];
    if (!emp || !verifySecret(parsed.data.pin, emp.pinHash)) {
      recordAuthTargetFailure(req, 'kiosk', code);
      await recordAudit({
        companyId: emp?.companyId ?? parsed.data.companyId ?? null,
        actorUserId: null,
        actorName: code,
        action: 'KIOSK_PUNCH_AUTH_FAILED',
        entityType: 'kiosk',
        entityId: code,
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid Employee ID or PIN' });
      return;
    }

    const [settings] = await db
      .select({ kioskEnabled: companySettings.kioskEnabled })
      .from(companySettings)
      .where(eq(companySettings.companyId, emp.companyId))
      .limit(1);
    if (settings && settings.kioskEnabled === false) {
      res.status(403).json({ error: 'Kiosk terminal is disabled by company policy' });
      return;
    }

    clearAuthTargetFailures(req, 'kiosk', code);

    // Server timestamp enforcement for live online punches; validated & flagged for explicit offline sync
    const serverNow = new Date();
    let punchTime = serverNow;
    let syncSource: 'KIOSK' | 'OFFLINE_SYNC' = 'KIOSK';
    let flaggedNote: string | undefined;

    if (parsed.data.isOfflineSync && parsed.data.timestampIso) {
      const candidate = new Date(parsed.data.timestampIso);
      const maxFutureMs = 2 * 60 * 1000;
      const maxPastMs = 365 * 24 * 60 * 60 * 1000;
      if (
        Number.isNaN(candidate.getTime()) ||
        candidate.getTime() - serverNow.getTime() > maxFutureMs ||
        serverNow.getTime() - candidate.getTime() > maxPastMs
      ) {
        res.status(400).json({ error: 'Offline punch timestamp is outside allowable bounds' });
        return;
      }
      punchTime = candidate;
      syncSource = 'OFFLINE_SYNC';
      if (Math.abs(serverNow.getTime() - candidate.getTime()) > 15 * 60 * 1000) {
        flaggedNote = '[OFFLINE_SYNC_FLAGGED] Timestamp differs from server time; review recommended.';
        await recordAudit({
          companyId: emp.companyId,
          actorUserId: null,
          actorName: emp.employeeCode,
          action: 'OFFLINE_PUNCH_FLAGGED',
          entityType: 'attendance_record',
          entityId: emp.id,
          newValues: {
            employeeCode: emp.employeeCode,
            action: parsed.data.action,
            claimedTimestamp: candidate.toISOString(),
            serverTimestamp: serverNow.toISOString(),
          },
          ipAddress: req.ip,
        });
      }
    }

    const geofencePolicy = await getGeofencePolicy(emp.companyId);
    const geo = evaluateGeofence(
      geofencePolicy,
      {
        latitude: parsed.data.latitude ?? null,
        longitude: parsed.data.longitude ?? null,
        accuracyMeters: parsed.data.accuracyMeters ?? null,
      },
      { isKiosk: true },
    );

    if (!geo.allowed) {
      res.status(403).json({ error: geo.errorMessage || 'Outside office geofence' });
      return;
    }

    const combinedNote = [flaggedNote, geo.flagNote].filter(Boolean).join(' | ') || undefined;

    const result = await executeAttendancePunch({
      companyId: emp.companyId,
      employeeId: emp.id,
      action: parsed.data.action,
      timestamp: punchTime,
      syncSource,
      clientTxId: parsed.data.clientTxId,
      deviceInfo: syncSource === 'OFFLINE_SYNC' ? 'Kiosk Offline Sync' : 'Kiosk Terminal',
      flaggedNote: combinedNote,
    });

    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'DUPLICATE_CHECK_IN') {
      res.status(409).json({ error: 'Already checked in for this shift today' });
      return;
    }
    if (msg === 'DUPLICATE_CHECK_OUT') {
      res.status(409).json({ error: 'Already checked out for this shift today' });
      return;
    }
    if (msg === 'NO_CHECK_IN') {
      res.status(400).json({ error: 'Cannot check out before checking in' });
      return;
    }
    if (msg === 'INVALID_CHECKOUT_TIME') {
      res.status(400).json({ error: 'Check-out time cannot be earlier than check-in time' });
      return;
    }
    if (msg === 'EMPLOYEE_INACTIVE') {
      res.status(403).json({ error: 'Employee account is inactive or suspended' });
      return;
    }
    if (msg === 'MONTH_CLOSED') {
      res.status(403).json({ error: 'This attendance month is closed by HR' });
      return;
    }
    console.error('Kiosk punch error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to record attendance' });
  }
});
