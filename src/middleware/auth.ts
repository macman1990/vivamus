import type { NextFunction, Request, Response } from 'express';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { employees, users } from '../db/tables.ts';
import { recordAudit } from '../server/audit.ts';
import {
  SESSION_COOKIE_NAME,
  parseCookies,
  verifyCookieCsrf,
  verifySessionToken,
} from '../server/security.ts';
import { isSessionInvalidated } from '../server/sessionStore.ts';

export type UserRole = 'SUPER_ADMIN' | 'HR_MANAGER' | 'SUPERVISOR' | 'EMPLOYEE';

export interface AuthenticatedContext {
  userId: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyId: number | null;
  employeeId: number | null;
  supervisorDepartmentId: number | null;
  authType: 'firebase' | 'session';
  tokenJti?: string;
  tokenExp?: number;
}

export interface AuthRequest extends Request {
  auth?: AuthenticatedContext;
}

export function isGoogleSsoEnabled(): boolean {
  return process.env['ENABLE_GOOGLE_SSO'] === 'true';
}

const VALID_ROLES: ReadonlySet<string> = new Set([
  'SUPER_ADMIN',
  'HR_MANAGER',
  'SUPERVISOR',
  'EMPLOYEE',
]);

async function validateUserIdentityAndScope(userRow: typeof users.$inferSelect): Promise<{
  ok: true;
} | {
  ok: false;
  status: number;
  error: string;
}> {
  if (!userRow.isActive) {
    return { ok: false, status: 403, error: 'Account is disabled' };
  }
  if (!VALID_ROLES.has(userRow.role)) {
    return { ok: false, status: 403, error: 'Forbidden: Invalid account role' };
  }
  if (!userRow.companyId) {
    return { ok: false, status: 403, error: 'Forbidden: Account has no valid company association' };
  }
  if (userRow.role === 'EMPLOYEE') {
    if (!userRow.employeeId) {
      return { ok: false, status: 403, error: 'Forbidden: Employee account has no valid employee profile' };
    }
    const [emp] = await db
      .select({ id: employees.id, companyId: employees.companyId, status: employees.status })
      .from(employees)
      .where(and(eq(employees.id, userRow.employeeId), eq(employees.companyId, userRow.companyId)))
      .limit(1);
    if (!emp || emp.status === 'TERMINATED' || emp.status === 'SUSPENDED') {
      return { ok: false, status: 403, error: 'Forbidden: Employee profile is missing or inactive' };
    }
  }
  return { ok: true };
}

export async function authenticateRequest(req: Request): Promise<
  | { ok: true; auth: AuthenticatedContext }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.authorization;
  let token = '';
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    const cookieTok = cookies[SESSION_COOKIE_NAME];
    if (cookieTok) {
      token = cookieTok.trim();
      usedCookie = true;
    }
  }

  if (!token) {
    return { ok: false, status: 401, error: 'Unauthorized: Missing authentication token' };
  }

  if (usedCookie && !verifyCookieCsrf(req)) {
    return { ok: false, status: 403, error: 'Forbidden: Invalid request origin' };
  }

  try {
    // 1. Verify server-signed session token
    if (token.startsWith('vva.')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        return { ok: false, status: 401, error: 'Unauthorized: Invalid or expired session' };
      }

      if (await isSessionInvalidated(payload.userId, payload.jti, payload.iatMs)) {
        return { ok: false, status: 401, error: 'Unauthorized: Session has been revoked' };
      }

      const [userRow] = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);

      if (!userRow) {
        return { ok: false, status: 401, error: 'Unauthorized: Account not found' };
      }

      if (userRow.role !== payload.role || userRow.companyId !== payload.companyId) {
        return { ok: false, status: 401, error: 'Unauthorized: Session claims no longer match account state' };
      }

      const identityCheck = await validateUserIdentityAndScope(userRow);
      if (!identityCheck.ok) {
        return identityCheck;
      }

      return {
        ok: true,
        auth: {
          userId: userRow.id,
          uid: userRow.uid,
          email: userRow.email,
          displayName: userRow.displayName,
          role: userRow.role as UserRole,
          companyId: userRow.companyId,
          employeeId: userRow.employeeId,
          supervisorDepartmentId: userRow.supervisorDepartmentId,
          authType: 'session',
          tokenJti: payload.jti,
          tokenExp: payload.exp,
        },
      };
    }

    // 2. Verify Firebase ID Token (ONLY when Google SSO is explicitly enabled)
    if (!isGoogleSsoEnabled()) {
      await recordAudit({
        companyId: null,
        actorUserId: null,
        actorName: 'Google SSO',
        action: 'GOOGLE_SSO_DISABLED_REJECTED',
        entityType: 'auth',
        entityId: 'google-sso',
        ipAddress: req.ip,
      });
      return {
        ok: false,
        status: 403,
        error: 'Google SSO is disabled on this server',
      };
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? '').trim().toLowerCase();

    let [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    if (!userRow && email && decoded.email_verified === true) {
      const byEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(2);

      if (byEmail.length > 1) {
        return { ok: false, status: 403, error: 'Forbidden: Ambiguous Google SSO account association' };
      }

      const candidate = byEmail[0];
      if (candidate) {
        // Bind UID only if the pre-provisioned account uses a local placeholder UID (not another Google UID)
        const isLocalPlaceholder =
          candidate.uid.startsWith('admin:') ||
          candidate.uid.startsWith('usr:') ||
          candidate.uid.startsWith('emp:');

        if (!isLocalPlaceholder && candidate.uid !== decoded.uid) {
          return { ok: false, status: 403, error: 'Forbidden: Google account UID mismatch' };
        }

        const preCheck = await validateUserIdentityAndScope(candidate);
        if (!preCheck.ok) {
          return preCheck;
        }

        const [updated] = await db
          .update(users)
          .set({ uid: decoded.uid, lastLoginAt: new Date() })
          .where(eq(users.id, candidate.id))
          .returning();
        userRow = updated;
      }
    }

    // Fail closed: NEVER auto-create a user or SUPER_ADMIN from Firebase login
    if (!userRow) {
      await recordAudit({
        companyId: null,
        actorUserId: null,
        actorName: email || decoded.uid,
        action: 'GOOGLE_SSO_UNPROVISIONED_REJECTED',
        entityType: 'auth',
        entityId: decoded.uid,
        newValues: { email: email || null },
        ipAddress: req.ip,
      });
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: Account is not provisioned for Google SSO. Contact your administrator.',
      };
    }

    const identityCheck = await validateUserIdentityAndScope(userRow);
    if (!identityCheck.ok) {
      return identityCheck;
    }

    return {
      ok: true,
      auth: {
        userId: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        displayName: userRow.displayName,
        role: userRow.role as UserRole,
        companyId: userRow.companyId,
        employeeId: userRow.employeeId,
        supervisorDepartmentId: userRow.supervisorDepartmentId,
        authType: 'firebase',
      },
    };
  } catch (error) {
    console.error('Authentication error:', error instanceof Error ? error.message : 'verification failed');
    return { ok: false, status: 401, error: 'Unauthorized: Token verification failed' };
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const result = await authenticateRequest(req);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  req.auth = result.auth;
  next();
};

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient permissions for this action' });
      return;
    }
    next();
  };
}

export function requireCompany(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.auth?.companyId) {
    res.status(403).json({ error: 'Forbidden: Company association is required' });
    return;
  }
  next();
}

export function getSupervisorDepartmentScope(authCtx: AuthenticatedContext): number | null {
  if (authCtx.role !== 'SUPERVISOR') return null;
  return authCtx.supervisorDepartmentId ?? null;
}

export function isSupervisorScopeValid(authCtx: AuthenticatedContext): boolean {
  return authCtx.role !== 'SUPERVISOR' || Boolean(authCtx.supervisorDepartmentId);
}

export function isEmployeeIdentityValid(authCtx: AuthenticatedContext): boolean {
  return authCtx.role !== 'EMPLOYEE' || Boolean(authCtx.employeeId);
}
