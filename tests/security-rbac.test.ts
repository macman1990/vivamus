import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vivamus-sec-'));
const tempDbPath = path.join(tempDir, 'sec-vivamus.db');

process.env['DB_MODE'] = 'sqlite';
process.env['SQLITE_DB_PATH'] = tempDbPath;
process.env['NODE_ENV'] = 'production';
process.env['VITEST'] = 'true';
delete process.env['SESSION_SECRET'];
delete process.env['ENABLE_GOOGLE_SSO'];
delete process.env['ENABLE_SOURCE_DOWNLOAD'];
delete process.env['SQL_HOST'];

let server: Server;
let baseUrl = '';

let adminToken = '';
let hrToken = '';
let supDeptAToken = '';
let supNullDeptToken = '';
let empA1Token = '';
let empB1Token = '';

let companyId = 0;
let deptAId = 0;
let deptBId = 0;
let empA1Id = 0;
let empB1Id = 0;
let empA1UserId = 0;
let empB1UserId = 0;
let hrUserId = 0;
let supNullUserId = 0;
let adminEmail = 'root@sec.test';

async function api<T>(
  urlPath: string,
  opts: RequestInit = {},
  token?: string,
): Promise<{ status: number; data: T; headers: Headers }> {
  const headers = new Headers(opts.headers);
  if (!headers.has('Content-Type') && typeof opts.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { status: res.status, data: data as T, headers: res.headers };
}

beforeAll(async () => {
  const { createApp } = await import('../server.ts');
  const app = await createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr !== 'string') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup failure
  }
});

describe('Vivamus Attendance — Phase 1 Security, Auth, RBAC & Isolation Suite', () => {
  it('initializes race-safely and enforces authorization on subsequent setup attempts', async () => {
    const statusRes = await api<{ needsSetup: boolean; googleSsoEnabled: boolean }>('/api/setup/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.data.needsSetup).toBe(true);
    expect(statusRes.data.googleSsoEnabled).toBe(false);

    const setupPayload = {
      companyName: 'Vivamus Security Corp',
      companyNameAr: 'فيفاموس للأمن',
      companyEmail: 'admin@sec.test',
      timezone: 'Africa/Cairo',
      workingDays: [0, 1, 2, 3, 4],
      standardDailyHours: 8,
      defaultGraceMinutes: 15,
      defaultBreakMinutes: 60,
      adminName: 'Root Admin',
      adminEmail: 'root@sec.test',
      adminPassword: 'StrongPassword1!',
      departmentName: 'Engineering',
      departmentNameAr: 'الهندسة',
      departmentCode: 'ENG',
      shiftName: 'Morning',
      shiftNameAr: 'الصباحية',
      shiftStartTime: '09:00',
      shiftEndTime: '17:00',
      loadDemoData: false,
    };

    // Concurrent first-time setup calls: only 1 may succeed; the second sees alreadyInitialized -> 401
    const [r1, r2] = await Promise.all([
      api<{ token?: string; company?: { id: number }; user?: { email: string }; error?: string }>('/api/setup/initialize', {
        method: 'POST',
        body: JSON.stringify(setupPayload),
      }),
      api<{ token?: string; company?: { id: number }; user?: { email: string }; error?: string }>('/api/setup/initialize', {
        method: 'POST',
        body: JSON.stringify({ ...setupPayload, adminEmail: 'attacker@sec.test' }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 401]);

    const winner = r1.status === 201 ? r1 : r2;
    adminToken = winner.data.token!;
    companyId = winner.data.company!.id;
    adminEmail = winner.data.user!.email;
    expect(adminToken).toBeTruthy();

    // Subsequent unauthenticated setup attempt fails with 401
    const unauthSetup = await api('/api/setup/initialize', {
      method: 'POST',
      body: JSON.stringify({ ...setupPayload, adminEmail: 'attacker2@sec.test' }),
    });
    expect(unauthSetup.status).toBe(401);
  });

  it('seeds scoped test entities (2 departments, HR, Supervisors, Employees) cleanly', async () => {
    const deptsBefore = await api<{ departments: Array<{ id: number; code: string }> }>(
      '/api/departments',
      {},
      adminToken,
    );
    expect(deptsBefore.status).toBe(200);
    deptAId = deptsBefore.data.departments[0]!.id;

    const deptBRes = await api<{ department: { id: number } }>(
      '/api/departments',
      { method: 'POST', body: JSON.stringify({ name: 'Sales', code: 'SLS' }) },
      adminToken,
    );
    expect(deptBRes.status).toBe(201);
    deptBId = deptBRes.data.department.id;

    const eA1 = await api<{ employee: { id: number } }>(
      '/api/employees',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: 'SEC-A1',
          fullName: 'Alice DeptA',
          email: 'alice@sec.test',
          departmentId: deptAId,
          hireDate: '2026-01-01',
          pin: '1111',
        }),
      },
      adminToken,
    );
    expect(eA1.status).toBe(201);
    empA1Id = eA1.data.employee.id;

    const eB1 = await api<{ employee: { id: number } }>(
      '/api/employees',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: 'SEC-B1',
          fullName: 'Bob DeptB',
          email: 'bob@sec.test',
          departmentId: deptBId,
          hireDate: '2026-01-01',
          pin: '2222',
        }),
      },
      adminToken,
    );
    expect(eB1.status).toBe(201);
    empB1Id = eB1.data.employee.id;

    const hrCreate = await api<{ user: { id: number } }>(
      '/api/users',
      {
        method: 'POST',
        body: JSON.stringify({
          email: 'hr@sec.test',
          displayName: 'HR Manager',
          role: 'HR_MANAGER',
          password: 'HrPassword1!',
        }),
      },
      adminToken,
    );
    expect(hrCreate.status).toBe(201);
    hrUserId = hrCreate.data.user.id;

    const supCreate = await api<{ user: { id: number } }>(
      '/api/users',
      {
        method: 'POST',
        body: JSON.stringify({
          email: 'supa@sec.test',
          displayName: 'Supervisor A',
          role: 'SUPERVISOR',
          supervisorDepartmentId: deptAId,
          password: 'SupPassword1!',
        }),
      },
      adminToken,
    );
    expect(supCreate.status).toBe(201);

    // Reject creating a SUPERVISOR without a department via API
    const supMissingDept = await api(
      '/api/users',
      {
        method: 'POST',
        body: JSON.stringify({
          email: 'bad-sup@sec.test',
          displayName: 'Unassigned Sup',
          role: 'SUPERVISOR',
          password: 'SupPassword1!',
        }),
      },
      adminToken,
    );
    expect(supMissingDept.status).toBe(400);

    // Login all actors
    const hrLogin = await api<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'email_password', email: 'hr@sec.test', secret: 'HrPassword1!' }),
    });
    expect(hrLogin.status).toBe(200);
    hrToken = hrLogin.data.token;

    const supLogin = await api<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'email_password', email: 'supa@sec.test', secret: 'SupPassword1!' }),
    });
    expect(supLogin.status).toBe(200);
    supDeptAToken = supLogin.data.token;

    const aLogin = await api<{ token: string; user: { id: number } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'employee_pin', employeeCode: 'SEC-A1', secret: '1111' }),
    });
    expect(aLogin.status).toBe(200);
    empA1Token = aLogin.data.token;
    empA1UserId = aLogin.data.user.id;

    const bLogin = await api<{ token: string; user: { id: number } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'employee_pin', employeeCode: 'SEC-B1', secret: '2222' }),
    });
    expect(bLogin.status).toBe(200);
    empB1Token = bLogin.data.token;
    empB1UserId = bLogin.data.user.id;
  });

  it('A. rejects EMPLOYEE attempts on restricted routes and blocks non-SUPER_ADMIN setup initialization', async () => {
    const blockedSetup = await api(
      '/api/setup/initialize',
      {
        method: 'POST',
        body: JSON.stringify({
          companyName: 'Rogue Co',
          timezone: 'Africa/Cairo',
          workingDays: [0, 1, 2, 3, 4],
          adminName: 'Rogue Admin',
          adminEmail: 'rogue@sec.test',
          adminPassword: 'Password123!',
          departmentName: 'Rogue',
          departmentCode: 'ROG',
          shiftName: 'Morning',
          shiftStartTime: '09:00',
          shiftEndTime: '17:00',
        }),
      },
      empA1Token,
    );
    expect(blockedSetup.status).toBe(403);

    expect((await api('/api/dashboard', {}, empA1Token)).status).toBe(403);
    expect((await api('/api/employees', {}, empA1Token)).status).toBe(403);
    expect((await api('/api/departments', {}, empA1Token)).status).toBe(403);
    expect((await api('/api/settings/company', {}, empA1Token)).status).toBe(403);
    expect((await api('/api/settings/system', {}, empA1Token)).status).toBe(403);
    expect((await api('/api/reports/monthly', {}, empA1Token)).status).toBe(403);
    expect((await api(`/api/reports/monthly?employeeId=${empB1Id}`, {}, empA1Token)).status).toBe(403);
    expect((await api(`/api/reports/monthly?departmentId=${deptAId}`, {}, empA1Token)).status).toBe(403);
    expect((await api(`/api/attendance/history?employeeId=${empB1Id}`, {}, empA1Token)).status).toBe(403);
    expect((await api(`/api/weekly-schedules/${empB1Id}`, {}, empA1Token)).status).toBe(403);
    expect((await api('/api/downloads/source-zip')).status).toBe(401);
    expect((await api('/api/downloads/source-zip', {}, empA1Token)).status).toBe(403);
    expect((await api('/api/downloads/source-zip', {}, adminToken)).status).toBe(403); // disabled in production

    // Cross-employee leave & permission creation blocked for EMPLOYEE
    const crossLeave = await api(
      '/api/leaves/requests',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeId: empB1Id,
          leaveTypeId: 1,
          startDate: '2026-06-01',
          endDate: '2026-06-01',
          reason: 'Cross employee attempt',
        }),
      },
      empA1Token,
    );
    expect(crossLeave.status).toBe(403);

    const crossSync = await api(
      '/api/attendance/sync',
      {
        method: 'POST',
        body: JSON.stringify({
          transactions: [
            {
              clientTxId: `cross-sync-${Date.now()}`,
              employeeId: empB1Id,
              action: 'CHECK_IN',
              timestampIso: new Date().toISOString(),
            },
          ],
        }),
      },
      empA1Token,
    );
    expect(crossSync.status).toBe(403);

    // Company switch blocked for non-authorized target tenant
    const badSwitch = await api(
      '/api/companies/switch',
      { method: 'POST', body: JSON.stringify({ companyId: companyId + 999 }) },
      adminToken,
    );
    expect(badSwitch.status).toBe(403);
  });

  it('B. fails closed with 403 when EMPLOYEE has null employeeId or SUPERVISOR has null departmentId', async () => {
    const { db } = await import('../src/db/index.ts');
    const { users } = await import('../src/db/tables.ts');
    const { hashSecret, signSessionToken } = await import('../src/server/security.ts');

    const [nullEmpUser] = await db
      .insert(users)
      .values({
        uid: `usr:nullemp:${Date.now()}`,
        companyId,
        email: 'nullemp@sec.test',
        displayName: 'Null Emp',
        role: 'EMPLOYEE',
        passwordHash: hashSecret('NullEmp123!'),
        employeeId: null,
        isActive: true,
      })
      .returning();

    const nullEmpToken = signSessionToken({
      userId: nullEmpUser!.id,
      uid: nullEmpUser!.uid,
      companyId,
      role: 'EMPLOYEE',
      employeeId: null,
    });

    expect((await api('/api/attendance/live', {}, nullEmpToken)).status).toBe(403);
    expect((await api('/api/leaves', {}, nullEmpToken)).status).toBe(403);
    expect((await api('/api/auth/me', {}, nullEmpToken)).status).toBe(403);

    const [nullSupUser] = await db
      .insert(users)
      .values({
        uid: `usr:nullsup:${Date.now()}`,
        companyId,
        email: 'nullsup@sec.test',
        displayName: 'Null Sup',
        role: 'SUPERVISOR',
        passwordHash: hashSecret('NullSup123!'),
        supervisorDepartmentId: null,
        isActive: true,
      })
      .returning();
    supNullUserId = nullSupUser!.id;

    supNullDeptToken = signSessionToken({
      userId: supNullUserId,
      uid: nullSupUser!.uid,
      companyId,
      role: 'SUPERVISOR',
      employeeId: null,
    });

    expect((await api('/api/dashboard', {}, supNullDeptToken)).status).toBe(403);
    expect((await api('/api/employees', {}, supNullDeptToken)).status).toBe(403);
    expect((await api('/api/attendance/live', {}, supNullDeptToken)).status).toBe(403);
    expect((await api('/api/departments', {}, supNullDeptToken)).status).toBe(403);
    expect((await api('/api/reports/monthly', {}, supNullDeptToken)).status).toBe(403);
  });

  it('C. strictly enforces SUPERVISOR department isolation across reads and writes', async () => {
    // Check in Bob (Dept B) and create leave + permission for Bob
    const bobCheckIn = await api<{ record: { id: number } }>(
      '/api/attendance/check-in',
      { method: 'POST', body: JSON.stringify({ clientTxId: `bob-in-${Date.now()}` }) },
      empB1Token,
    );
    expect(bobCheckIn.status).toBe(200);
    const bobRecordId = bobCheckIn.data.record.id;

    const leavesB = await api<{ leaveTypes: Array<{ id: number }> }>('/api/leaves', {}, empB1Token);
    const leaveBRes = await api<{ request: { id: number } }>(
      '/api/leaves/requests',
      {
        method: 'POST',
        body: JSON.stringify({
          leaveTypeId: leavesB.data.leaveTypes[0]!.id,
          startDate: '2026-07-01',
          endDate: '2026-07-01',
          reason: 'Dept B leave',
        }),
      },
      empB1Token,
    );
    expect(leaveBRes.status).toBe(201);
    const bobLeaveId = leaveBRes.data.request.id;

    const permBRes = await api<{ permission: { id: number } }>(
      '/api/permissions',
      {
        method: 'POST',
        body: JSON.stringify({
          permissionDate: '2026-07-02',
          permissionType: 'PERSONAL',
          startTime: '10:00',
          endTime: '11:00',
          reason: 'Dept B errand',
        }),
      },
      empB1Token,
    );
    expect(permBRes.status).toBe(201);
    const bobPermId = permBRes.data.permission.id;

    // Supervisor A listing sees only Dept A
    const supEmps = await api<{ employees: Array<{ id: number; departmentId: number }> }>(
      '/api/employees',
      {},
      supDeptAToken,
    );
    expect(supEmps.status).toBe(200);
    expect(supEmps.data.employees.every((e) => e.departmentId === deptAId)).toBe(true);
    expect(supEmps.data.employees.some((e) => e.id === empB1Id)).toBe(false);

    const supLive = await api<{ rows: Array<{ employeeId: number; departmentId: number }> }>(
      '/api/attendance/live',
      {},
      supDeptAToken,
    );
    expect(supLive.status).toBe(200);
    expect(supLive.data.rows.every((r) => r.departmentId === deptAId)).toBe(true);

    // Cross-department reads & mutations return 403 for Supervisor A
    expect((await api(`/api/attendance/history?employeeId=${empB1Id}`, {}, supDeptAToken)).status).toBe(403);
    expect((await api(`/api/attendance/events/${bobRecordId}`, {}, supDeptAToken)).status).toBe(403);
    expect((await api(`/api/weekly-schedules/${empB1Id}`, {}, supDeptAToken)).status).toBe(403);
    expect((await api(`/api/reports/monthly?departmentId=${deptBId}`, {}, supDeptAToken)).status).toBe(403);
    expect((await api(`/api/reports/monthly?employeeId=${empB1Id}`, {}, supDeptAToken)).status).toBe(403);

    expect(
      (
        await api(
          `/api/attendance/${bobRecordId}/correct`,
          { method: 'PATCH', body: JSON.stringify({ status: 'PRESENT', reason: 'Cross dept tamper' }) },
          supDeptAToken,
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await api(
          `/api/leaves/requests/${bobLeaveId}/review`,
          { method: 'PATCH', body: JSON.stringify({ status: 'APPROVED' }) },
          supDeptAToken,
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await api(
          `/api/permissions/${bobPermId}/review`,
          { method: 'PATCH', body: JSON.stringify({ status: 'APPROVED' }) },
          supDeptAToken,
        )
      ).status,
    ).toBe(403);
  });

  it('D. disables Google SSO by default and never auto-creates SUPER_ADMIN or upgrades EMPLOYEE when enabled', async () => {
    const { adminAuth } = await import('../src/lib/firebase-admin.ts');
    const spy = vi.spyOn(adminAuth, 'verifyIdToken');

    // Disabled by default -> 403 even before token verification
    const disabledRes = await api('/api/auth/me', {}, 'fake.firebase.idtoken');
    expect(disabledRes.status).toBe(403);
    expect(spy).not.toHaveBeenCalled();

    // Enable Google SSO explicitly and test unprovisioned & provisioned accounts
    process.env['ENABLE_GOOGLE_SSO'] = 'true';

    spy.mockResolvedValueOnce({
      uid: 'google-unknown-attacker',
      email: 'stranger@gmail.com',
      email_verified: true,
    } as never);
    const strangerRes = await api('/api/auth/me', {}, 'google-stranger-token');
    expect(strangerRes.status).toBe(403);

    // Ensure stranger was NOT created in users table
    const { db } = await import('../src/db/index.ts');
    const { users } = await import('../src/db/tables.ts');
    const { eq } = await import('drizzle-orm');
    const createdStranger = await db.select().from(users).where(eq(users.email, 'stranger@gmail.com'));
    expect(createdStranger.length).toBe(0);

    // Existing EMPLOYEE signing in with matching Google email retains EMPLOYEE role (never upgraded)
    spy.mockResolvedValueOnce({
      uid: 'google-alice-uid',
      email: 'alice@sec.test',
      email_verified: true,
    } as never);
    const empGoogleRes = await api<{ user: { role: string } }>('/api/auth/me', {}, 'google-alice-token');
    expect(empGoogleRes.status).toBe(200);
    expect(empGoogleRes.data.user.role).toBe('EMPLOYEE');

    // Existing SUPER_ADMIN works cleanly when pre-provisioned
    spy.mockResolvedValueOnce({
      uid: 'google-root-uid',
      email: adminEmail,
      email_verified: true,
    } as never);
    const adminGoogleRes = await api<{ user: { role: string } }>('/api/auth/me', {}, 'google-root-token');
    expect(adminGoogleRes.status).toBe(200);
    expect(adminGoogleRes.data.user.role).toBe('SUPER_ADMIN');

    spy.mockRestore();
    delete process.env['ENABLE_GOOGLE_SSO'];
  });

  it('E. enforces strict notification ownership on list, read, and read-all', async () => {
    const { db } = await import('../src/db/index.ts');
    const { notifications } = await import('../src/db/tables.ts');
    const { createNotification } = await import('../src/server/audit.ts');
    const { eq } = await import('drizzle-orm');

    await createNotification({
      companyId,
      targetRole: 'HR_MANAGER',
      title: 'HR Confidential Alert',
      message: 'HR only',
      category: 'SYSTEM',
    });
    await createNotification({
      companyId,
      targetUserId: empA1UserId,
      title: 'Alice Personal Notice',
      message: 'Only Alice',
      category: 'LEAVE',
    });
    await createNotification({
      companyId,
      targetUserId: empB1UserId,
      title: 'Bob Personal Notice',
      message: 'Only Bob',
      category: 'LEAVE',
    });

    const allRows = await db.select().from(notifications).where(eq(notifications.companyId, companyId));
    const hrNotif = allRows.find((n) => n.targetRole === 'HR_MANAGER' && n.title === 'HR Confidential Alert')!;
    const aliceNotif = allRows.find((n) => n.targetUserId === empA1UserId)!;
    const bobNotif = allRows.find((n) => n.targetUserId === empB1UserId)!;

    const aliceList = await api<{ notifications: Array<{ id: number }> }>('/api/notifications', {}, empA1Token);
    expect(aliceList.status).toBe(200);
    expect(aliceList.data.notifications.some((n) => n.id === aliceNotif.id)).toBe(true);
    expect(aliceList.data.notifications.some((n) => n.id === hrNotif.id || n.id === bobNotif.id)).toBe(false);

    expect((await api(`/api/notifications/${hrNotif.id}/read`, { method: 'PATCH' }, empA1Token)).status).toBe(403);
    expect((await api(`/api/notifications/${bobNotif.id}/read`, { method: 'PATCH' }, empA1Token)).status).toBe(403);

    const readAll = await api('/api/notifications/read-all', { method: 'POST' }, empA1Token);
    expect(readAll.status).toBe(200);

    const afterRows = await db.select().from(notifications).where(eq(notifications.companyId, companyId));
    expect(afterRows.find((n) => n.id === aliceNotif.id)?.isRead).toBe(true);
    expect(afterRows.find((n) => n.id === hrNotif.id)?.isRead).toBe(false);
    expect(afterRows.find((n) => n.id === bobNotif.id)?.isRead).toBe(false);
  });

  it('F. persists SESSION_SECRET across reloads, sets HttpOnly cookies with CSRF checks, revokes sessions, and syncs PINs', async () => {
    const { resetSessionSecretCacheForTest } = await import('../src/server/security.ts');
    const secretFile = path.join(tempDir, '.vivamus-session-secret');
    expect(fs.existsSync(secretFile)).toBe(true);

    // Login sets HttpOnly cookie
    const loginRes = await api<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'employee_pin', employeeCode: 'SEC-A1', secret: '1111' }),
    });
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    const cookiePair = setCookie.split(';')[0]!;

    // Cookie CSRF check rejects state-changing cookie-authenticated request without X-Requested-With / Origin
    const csrfBlocked = await fetch(`${baseUrl}/api/notifications/read-all`, {
      method: 'POST',
      headers: { Cookie: cookiePair },
    });
    expect(csrfBlocked.status).toBe(403);

    const cookieAllowed = await fetch(`${baseUrl}/api/notifications/read-all`, {
      method: 'POST',
      headers: { Cookie: cookiePair, 'X-Requested-With': 'VivamusApp' },
    });
    expect(cookieAllowed.status).toBe(200);

    // Simulate process restart by clearing in-memory secret cache: token still verifies from persisted file!
    resetSessionSecretCacheForTest();
    expect((await api('/api/auth/me', {}, loginRes.data.token)).status).toBe(200);

    // Explicit logout revokes session immediately
    const logoutRes = await api('/api/auth/logout', { method: 'POST' }, loginRes.data.token);
    expect(logoutRes.status).toBe(200);
    expect((await api('/api/auth/me', {}, loginRes.data.token)).status).toBe(401);

    // Employee PIN change via PATCH /api/employees/:id revokes prior sessions and syncs users.passwordHash
    const pinChange = await api(
      `/api/employees/${empA1Id}`,
      { method: 'PATCH', body: JSON.stringify({ pin: '9999' }) },
      adminToken,
    );
    expect(pinChange.status).toBe(200);

    // Prior empA1Token is revoked immediately
    expect((await api('/api/auth/me', {}, empA1Token)).status).toBe(401);

    // Old PIN fails
    const oldPinFail = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'employee_pin', employeeCode: 'SEC-A1', secret: '1111' }),
    });
    expect(oldPinFail.status).toBe(401);

    // New PIN succeeds via both employee_pin AND email_password (passwordHash synchronized)
    const newPinLogin = await api<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'employee_pin', employeeCode: 'SEC-A1', secret: '9999' }),
    });
    expect(newPinLogin.status).toBe(200);
    empA1Token = newPinLogin.data.token;

    const syncedEmailLogin = await api<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'email_password', email: 'alice@sec.test', secret: '9999' }),
    });
    expect(syncedEmailLogin.status).toBe(200);

    // User deactivation immediately revokes existing sessions (401) and blocks new logins (403)
    const hrDeactivate = await api(
      `/api/users/${hrUserId}`,
      { method: 'PATCH', body: JSON.stringify({ isActive: false }) },
      adminToken,
    );
    expect(hrDeactivate.status).toBe(200);
    expect((await api('/api/auth/me', {}, hrToken)).status).toBe(401);
    const deactivatedRelogin = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'email_password', email: 'hr@sec.test', secret: 'HrPassword1!' }),
    });
    expect(deactivatedRelogin.status).toBe(403);
  });

  it('G. serializes concurrent punches (409 on duplicate), enforces server timestamps online, and flags offline drift', async () => {
    const spoofedPastIso = '2026-01-15T07:00:00.000Z';

    // Concurrent online kiosk check-ins: ignore spoofed timestampIso, only 1 succeeds (200) and the other returns 409
    const [p1, p2] = await Promise.all([
      api<{ record?: { workDate: string; checkInAt: string }; error?: string }>('/api/kiosk/punch', {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: 'SEC-A1',
          pin: '9999',
          action: 'CHECK_IN',
          timestampIso: spoofedPastIso,
        }),
      }),
      api<{ record?: { workDate: string; checkInAt: string }; error?: string }>('/api/kiosk/punch', {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: 'SEC-A1',
          pin: '9999',
          action: 'CHECK_IN',
          timestampIso: spoofedPastIso,
        }),
      }),
    ]);

    expect([p1.status, p2.status].sort()).toEqual([200, 409]);
    const succeeded = p1.status === 200 ? p1 : p2;
    // Server time was used, NOT spoofed 2026-01-15
    expect(succeeded.data.record!.workDate).not.toBe('2026-01-15');

    // Explicit offline sync with large drift (>15 min) is flagged and audited
    const driftTs = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const offlineDrift = await api<{ record: { notes: string | null } }>('/api/kiosk/punch', {
      method: 'POST',
      body: JSON.stringify({
        employeeCode: 'SEC-A1',
        pin: '9999',
        action: 'CHECK_IN',
        timestampIso: driftTs,
        isOfflineSync: true,
        clientTxId: `drift-${Date.now()}`,
      }),
    });
    expect(offlineDrift.status).toBe(200);
    expect(offlineDrift.data.record.notes).toContain('[OFFLINE_SYNC_FLAGGED]');

    // Future offline timestamp outside tolerance (> 2 min) is rejected with 400
    const futureTs = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const futureReject = await api('/api/kiosk/punch', {
      method: 'POST',
      body: JSON.stringify({
        employeeCode: 'SEC-A1',
        pin: '9999',
        action: 'CHECK_OUT',
        timestampIso: futureTs,
        isOfflineSync: true,
      }),
    });
    expect(futureReject.status).toBe(400);
  });

  it('H. applies rate limiting on repeated invalid authentication attempts and verifies frontend RBAC page policy', async () => {
    const { resolveAuthorizedPage } = await import('../src/lib/rbac.ts');
    expect(resolveAuthorizedPage('EMPLOYEE', 'dashboard')).toBe('self-service');
    expect(resolveAuthorizedPage('EMPLOYEE', 'users')).toBe('self-service');
    expect(resolveAuthorizedPage('EMPLOYEE', 'system-settings')).toBe('self-service');
    expect(resolveAuthorizedPage('SUPERVISOR', 'users')).toBe('dashboard');
    expect(resolveAuthorizedPage('HR_MANAGER', 'system-settings')).toBe('dashboard');
    expect(resolveAuthorizedPage('SUPER_ADMIN', 'system-settings')).toBe('system-settings');

    // Trigger rate limiting on bad kiosk PIN attempts
    let saw429 = false;
    for (let i = 0; i < 10; i++) {
      const attempt = await api('/api/kiosk/lookup', {
        method: 'POST',
        body: JSON.stringify({ employeeCode: 'SEC-B1', pin: '0000' }),
      });
      if (attempt.status === 429) {
        saw429 = true;
        break;
      }
      expect(attempt.status).toBe(401);
    }
    expect(saw429).toBe(true);
  });
});
