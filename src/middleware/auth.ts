import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/tables.ts';
import { verifySessionToken } from '../server/security.ts';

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
}

export interface AuthRequest extends Request {
  auth?: AuthenticatedContext;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    // 1. Check server-signed Employee/Admin session token
    if (token.startsWith('vva.')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
        return;
      }
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);

      const userRow = rows[0];
      if (!userRow || !userRow.isActive) {
        res.status(401).json({ error: 'Unauthorized: Account disabled or not found' });
        return;
      }

      req.auth = {
        userId: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        displayName: userRow.displayName,
        role: userRow.role as UserRole,
        companyId: userRow.companyId,
        employeeId: userRow.employeeId,
        supervisorDepartmentId: userRow.supervisorDepartmentId,
        authType: 'session',
      };
      next();
      return;
    }

    // 2. Verify Firebase ID Token
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email ?? '';
    const displayName = decoded.name ?? (email.split('@')[0] || 'Administrator');

    let userRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    let userRow = userRows[0];

    if (!userRow && email) {
      // Check if an account was pre-provisioned by email
      const byEmail = await db
        .select()
        .from(users)
        .where(eq(users.email, email.toLowerCase()))
        .limit(1);
      if (byEmail[0]) {
        const updated = await db
          .update(users)
          .set({ uid: decoded.uid, lastLoginAt: new Date() })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        userRow = updated[0];
      }
    }

    if (!userRow) {
      // Atomic upsert for first-time Firebase user
      const upserted = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email: email.toLowerCase(),
          displayName,
          role: 'SUPER_ADMIN',
          isActive: true,
          lastLoginAt: new Date(),
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: email.toLowerCase(), lastLoginAt: new Date() },
        })
        .returning();
      userRow = upserted[0];
    }

    if (!userRow || !userRow.isActive) {
      res.status(403).json({ error: 'Account is inactive' });
      return;
    }

    req.auth = {
      userId: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      displayName: userRow.displayName,
      role: userRow.role as UserRole,
      companyId: userRow.companyId,
      employeeId: userRow.employeeId,
      supervisorDepartmentId: userRow.supervisorDepartmentId,
      authType: 'firebase',
    };
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(401).json({ error: 'Unauthorized: Token verification failed' });
  }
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
    res.status(400).json({ error: 'Company setup is required before accessing this resource' });
    return;
  }
  next();
}
