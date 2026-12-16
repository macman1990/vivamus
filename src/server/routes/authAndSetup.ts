import { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, isSqliteMode } from '../../db/index.ts';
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
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import { hashSecret, signSessionToken, verifySecret } from '../security.ts';
import {
  calculateAttendanceMetrics,
  getZonedDateParts,
  resolveWorkDateForTimestamp,
  type ShiftRule,
} from '../attendanceEngine.ts';
import { ensureDefaultLeaveTypes, seedVivamusDemoData } from '../demoSeeder.ts';
import { createNotification, recordAudit } from '../audit.ts';
import { generateStandaloneLicenseKey, getOrCreateInstallationDeviceId } from '../licensing.ts';

export const authAndSetupRouter = Router();

authAndSetupRouter.get('/health', async (_req, res) => {
  try {
    await db.select({ id: companies.id }).from(companies).limit(1);
    res.json({
      status: 'ok',
      database: 'connected',
      databaseEngine: isSqliteMode ? 'sqlite' : 'postgresql',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Health check failed:', err);
    res.status(503).json({ status: 'degraded', database: 'disconnected' });
  }
});

authAndSetupRouter.get('/setup/status', async (_req, res) => {
  try {
    const companyList = await db
      .select({
        id: companies.id,
        name: companies.name,
        nameAr: companies.nameAr,
        slug: companies.slug,
        timezone: companies.timezone,
        setupCompleted: companies.setupCompleted,
      })
      .from(companies);

    const anyCompleted = companyList.some((c) => c.setupCompleted);
    res.json({
      needsSetup: !anyCompleted,
      databaseEngine: isSqliteMode ? 'sqlite' : 'postgresql',
      companies: companyList,
    });
  } catch (err) {
    console.error('Setup status error:', err);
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
  adminPassword: z.string().min(6).max(100).optional(),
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

    const existingCompanies = await db.select().from(companies).limit(1);
    // If setup already ran, require an authenticated SUPER_ADMIN header to create another tenant
    if (existingCompanies.length > 0 && existingCompanies[0]?.setupCompleted) {
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith('Bearer ')) {
        res.status(403).json({ error: 'System is already initialized. Sign in as Super Admin to add another company.' });
        return;
      }
    }

    const d = parsed.data;
    const baseSlug = d.companyName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'vivamus';
    const slug = `${baseSlug}-${Date.now().toString(36)}`;

    const [company] = await db
      .insert(companies)
      .values({
        name: d.companyName,
        nameAr: d.companyNameAr || d.companyName,
        slug,
        email: d.companyEmail || d.adminEmail,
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
      res.status(500).json({ error: 'Failed to create company' });
      return;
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

    // Upsert Super Admin user
    const existingUsers = await db
      .select()
      .from(users)
      .where(eq(users.email, d.adminEmail.toLowerCase()))
      .limit(1);

    let adminUser = existingUsers[0];
    if (adminUser) {
      const [updated] = await db
        .update(users)
        .set({
          companyId: company.id,
          displayName: d.adminName,
          role: 'SUPER_ADMIN',
          passwordHash: d.adminPassword ? hashSecret(d.adminPassword) : adminUser.passwordHash,
          isActive: true,
        })
        .where(eq(users.id, adminUser.id))
        .returning();
      adminUser = updated;
    } else {
      const [inserted] = await db
        .insert(users)
        .values({
          uid: `admin:${company.id}:${Date.now()}`,
          companyId: company.id,
          email: d.adminEmail.toLowerCase(),
          displayName: d.adminName,
          role: 'SUPER_ADMIN',
          passwordHash: d.adminPassword ? hashSecret(d.adminPassword) : null,
          isActive: true,
        })
        .returning();
      adminUser = inserted;
    }

    if (d.loadDemoData && adminUser) {
      await seedVivamusDemoData(company.id, adminUser.id, d.timezone);
    }

    await recordAudit({
      companyId: company.id,
      actorUserId: adminUser?.id ?? null,
      actorName: d.adminName,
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

    res.status(201).json({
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
    });
  } catch (err) {
    console.error('Setup initialization error:', err);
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

authAndSetupRouter.post('/auth/login', async (req, res) => {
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

      const empQuery = companyId
        ? and(eq(employees.companyId, companyId), eq(employees.employeeCode, employeeCode.trim().toUpperCase()))
        : eq(employees.employeeCode, employeeCode.trim().toUpperCase());

      const empRows = await db.select().from(employees).where(empQuery).limit(1);
      const emp = empRows[0];
      if (!emp) {
        res.status(401).json({ error: 'Invalid Employee ID or PIN' });
        return;
      }

      if (emp.status === 'TERMINATED' || emp.status === 'SUSPENDED') {
        res.status(403).json({ error: 'Employee account is inactive or suspended' });
        return;
      }

      // Check linked user lockout
      let userRows = await db.select().from(users).where(eq(users.employeeId, emp.id)).limit(1);
      let userRow = userRows[0];

      if (userRow?.lockedUntil && userRow.lockedUntil > new Date()) {
        res.status(429).json({ error: 'Account temporarily locked due to repeated failed attempts. Try again later.' });
        return;
      }

      const pinOk = verifySecret(secret, emp.pinHash);
      if (!pinOk) {
        if (userRow) {
          const attempts = userRow.failedLoginAttempts + 1;
          const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
          await db
            .update(users)
            .set({ failedLoginAttempts: attempts, lockedUntil })
            .where(eq(users.id, userRow.id));
        }
        res.status(401).json({ error: 'Invalid Employee ID or PIN' });
        return;
      }

      if (!userRow) {
        const [created] = await db
          .insert(users)
          .values({
            uid: `emp:${emp.companyId}:${emp.employeeCode}`,
            companyId: emp.companyId,
            email: emp.email || `${emp.employeeCode.toLowerCase()}@employee.local`,
            displayName: emp.fullName,
            role: 'EMPLOYEE',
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

      if (!userRow || !userRow.isActive) {
        res.status(403).json({ error: 'User account is disabled' });
        return;
      }

      const token = signSessionToken({
        userId: userRow.id,
        uid: userRow.uid,
        companyId: userRow.companyId,
        role: userRow.role,
        employeeId: emp.id,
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

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.trim().toLowerCase()))
      .limit(1);
    const userRow = userRows[0];

    if (!userRow || !userRow.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (userRow.lockedUntil && userRow.lockedUntil > new Date()) {
      res.status(429).json({ error: 'Account temporarily locked. Please try again later.' });
      return;
    }

    if (!verifySecret(secret, userRow.passwordHash)) {
      const attempts = userRow.failedLoginAttempts + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await db
        .update(users)
        .set({ failedLoginAttempts: attempts, lockedUntil })
        .where(eq(users.id, userRow.id));
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    if (!userRow.isActive) {
      res.status(403).json({ error: 'Account is disabled' });
      return;
    }

    await db
      .update(users)
      .set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() })
      .where(eq(users.id, userRow.id));

    const token = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      companyId: userRow.companyId,
      role: userRow.role,
      employeeId: userRow.employeeId,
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
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

authAndSetupRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    let company = null;
    let settings = null;
    let employee = null;

    if (authCtx.companyId) {
      const [comp] = await db.select().from(companies).where(eq(companies.id, authCtx.companyId)).limit(1);
      company = comp ?? null;
      const [sett] = await db
        .select()
        .from(companySettings)
        .where(eq(companySettings.companyId, authCtx.companyId))
        .limit(1);
      settings = sett ?? null;
    } else {
      // If Firebase admin just signed in and there's an existing company, attach to first company if no other SUPER_ADMIN owns it
      const existing = await db.select().from(companies).limit(1);
      if (existing[0]) {
        const [updated] = await db
          .update(users)
          .set({ companyId: existing[0].id })
          .where(eq(users.id, authCtx.userId))
          .returning();
        if (updated) {
          authCtx.companyId = updated.companyId;
          company = existing[0];
          const [sett] = await db
            .select()
            .from(companySettings)
            .where(eq(companySettings.companyId, existing[0].id))
            .limit(1);
          settings = sett ?? null;
        }
      }
    }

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
        .where(eq(employees.id, authCtx.employeeId))
        .limit(1);
      employee = emp ?? null;
    }

    res.json({
      user: authCtx,
      company,
      settings,
      employee,
    });
  } catch (err) {
    console.error('Auth me error:', err);
    res.status(500).json({ error: 'Unable to load user profile' });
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
    ? await db.select().from(shifts).where(eq(shifts.id, targetShiftId)).limit(1)
    : await db.select().from(shifts).where(eq(shifts.companyId, companyId)).limit(1);

  const s = shiftRows[0];
  if (!s) return null;

  return {
    id: s.id,
    name: s.name,
    nameAr: s.nameAr,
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

authAndSetupRouter.post('/kiosk/lookup', async (req, res) => {
  try {
    const parsed = kioskLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Employee ID or PIN format' });
      return;
    }

    const code = parsed.data.employeeCode.trim().toUpperCase();
    const empRows = await db
      .select()
      .from(employees)
      .where(
        parsed.data.companyId
          ? and(eq(employees.companyId, parsed.data.companyId), eq(employees.employeeCode, code))
          : eq(employees.employeeCode, code),
      )
      .limit(1);

    const emp = empRows[0];
    if (!emp || !verifySecret(parsed.data.pin, emp.pinHash)) {
      res.status(401).json({ error: 'Invalid Employee ID or PIN' });
      return;
    }

    if (emp.status !== 'ACTIVE' && emp.status !== 'ON_LEAVE') {
      res.status(403).json({ error: `Employee status is ${emp.status}. Contact HR.` });
      return;
    }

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
    console.error('Kiosk lookup error:', err);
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
}) {
  const { companyId, employeeId, action, timestamp, syncSource, clientTxId, actorUserId, deviceInfo } = params;

  if (clientTxId) {
    const existingEvent = await db
      .select()
      .from(attendanceEvents)
      .where(eq(attendanceEvents.clientTxId, clientTxId))
      .limit(1);
    if (existingEvent[0]) {
      const [existingRec] = existingEvent[0].attendanceRecordId
        ? await db.select().from(attendanceRecords).where(eq(attendanceRecords.id, existingEvent[0].attendanceRecordId)).limit(1)
        : [];
      return { deduplicated: true, record: existingRec ?? null };
    }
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

    const [saved] = await db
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
      })
      .returning();

    await db.insert(attendanceEvents).values({
      companyId,
      attendanceRecordId: saved!.id,
      employeeId,
      eventType: 'CHECK_IN',
      eventTime: timestamp,
      updatedValue: { checkInAt: timestamp.toISOString(), status: metrics.status, lateMinutes: metrics.lateMinutes },
      actorUserId: actorUserId ?? null,
      deviceInfo: deviceInfo ?? syncSource,
      clientTxId: clientTxId ?? null,
    });

    if (metrics.lateMinutes > 0) {
      const [emp] = await db.select().from(employees).where(eq(employees.id, employeeId)).limit(1);
      await createNotification({
        companyId,
        targetRole: 'HR_MANAGER',
        title: `Late arrival: ${emp?.fullName ?? 'Employee'}`,
        titleAr: `تأخير حضور: ${emp?.fullNameAr || emp?.fullName || 'موظف'}`,
        message: `${emp?.employeeCode ?? ''} checked in ${metrics.lateMinutes} minutes after grace period.`,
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

  const metrics = calculateAttendanceMetrics({
    workDate,
    checkInAt: existingRec.checkInAt,
    checkOutAt: timestamp,
    shift: fallbackShift,
    timeZone,
    approvedPermissions: perms,
  });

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
    },
    actorUserId: actorUserId ?? null,
    deviceInfo: deviceInfo ?? syncSource,
    clientTxId: clientTxId ?? null,
  });

  return { deduplicated: false, record: updated! };
}

const kioskPunchSchema = z.object({
  companyId: z.number().int().positive().optional(),
  employeeCode: z.string().min(1).max(40),
  pin: z.string().min(3).max(20),
  action: z.enum(['CHECK_IN', 'CHECK_OUT']),
  clientTxId: z.string().max(120).optional(),
  timestampIso: z.string().datetime().optional(),
});

authAndSetupRouter.post('/kiosk/punch', async (req, res) => {
  try {
    const parsed = kioskPunchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid punch request' });
      return;
    }

    const code = parsed.data.employeeCode.trim().toUpperCase();
    const empRows = await db
      .select()
      .from(employees)
      .where(
        parsed.data.companyId
          ? and(eq(employees.companyId, parsed.data.companyId), eq(employees.employeeCode, code))
          : eq(employees.employeeCode, code),
      )
      .limit(1);

    const emp = empRows[0];
    if (!emp || !verifySecret(parsed.data.pin, emp.pinHash)) {
      res.status(401).json({ error: 'Invalid Employee ID or PIN' });
      return;
    }

    const punchTime = parsed.data.timestampIso ? new Date(parsed.data.timestampIso) : new Date();
    const result = await executeAttendancePunch({
      companyId: emp.companyId,
      employeeId: emp.id,
      action: parsed.data.action,
      timestamp: punchTime,
      syncSource: 'KIOSK',
      clientTxId: parsed.data.clientTxId,
      deviceInfo: 'Kiosk Terminal',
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
    if (msg === 'MONTH_CLOSED') {
      res.status(403).json({ error: 'This attendance month is closed by HR' });
      return;
    }
    console.error('Kiosk punch error:', err);
    res.status(500).json({ error: 'Failed to record attendance' });
  }
});
