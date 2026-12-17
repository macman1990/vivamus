import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vivamus-e2e-'));
const tempDbPath = path.join(tempDir, 'test-vivamus.db');

process.env['DB_MODE'] = 'sqlite';
process.env['SQLITE_DB_PATH'] = tempDbPath;
process.env['NODE_ENV'] = 'production';
process.env['VITEST'] = 'true';
delete process.env['SQL_HOST'];

let server: Server;
let baseUrl = '';
let adminToken = '';
let employeeToken = '';
let createdEmpId = 0;
let createdEmpCode = 'VIV-2001';
let recordIdToCorrect = 0;

async function api<T>(urlPath: string, opts: RequestInit = {}, token?: string): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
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
    // ignore cleanup error
  }
});

describe('Vivamus Attendance — Standalone SQLite E2E Flow', () => {
  it('boots health & setup status cleanly on standalone SQLite without external DB', async () => {
    const health = await api<{ status: string; databaseEngine: string }>('/api/health');
    expect(health.status).toBe(200);
    expect(health.data.status).toBe('ok');
    expect(health.data.databaseEngine).toBe('sqlite');

    const setup = await api<{ needsSetup: boolean; databaseEngine: string }>('/api/setup/status');
    expect(setup.status).toBe(200);
    expect(setup.data.needsSetup).toBe(true);
    expect(setup.data.databaseEngine).toBe('sqlite');
    expect(fs.existsSync(tempDbPath)).toBe(true);
  });

  it('completes setup wizard with Arabic & English metadata and seeds demo data', async () => {
    const res = await api<{
      token: string;
      company: { id: number; name: string; nameAr: string };
      user: { role: string };
    }>('/api/setup/initialize', {
      method: 'POST',
      body: JSON.stringify({
        companyName: 'Vivamus Tech',
        companyNameAr: 'فيفاموس للتقنية',
        companyEmail: 'hr@vivamus.test',
        timezone: 'Africa/Cairo',
        workingDays: [0, 1, 2, 3, 4],
        standardDailyHours: 8,
        defaultGraceMinutes: 15,
        defaultBreakMinutes: 60,
        adminName: 'Admin User',
        adminEmail: 'admin@vivamus.test',
        adminPassword: 'Password123!',
        departmentName: 'Engineering',
        departmentNameAr: 'الهندسة',
        departmentCode: 'ENG',
        shiftName: 'Morning Shift',
        shiftNameAr: 'الوردية الصباحية',
        shiftStartTime: '09:00',
        shiftEndTime: '17:00',
        loadDemoData: true,
      }),
    });
    expect(res.status).toBe(201);
    expect(res.data.token).toBeTruthy();
    expect(res.data.user.role).toBe('SUPER_ADMIN');
    expect(res.data.company.nameAr).toBe('فيفاموس للتقنية');
    adminToken = res.data.token;
  });

  it('authenticates Admin password, rejects invalid credentials, and authenticates Employee PIN', async () => {
    const bad = await api<{ error: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'email_password', email: 'admin@vivamus.test', secret: 'WrongPassword' }),
    });
    expect(bad.status).toBe(401);

    const goodAdmin = await api<{ token: string; user: { role: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'email_password', email: 'admin@vivamus.test', secret: 'Password123!' }),
    });
    expect(goodAdmin.status).toBe(200);
    expect(goodAdmin.data.user.role).toBe('SUPER_ADMIN');
    adminToken = goodAdmin.data.token;

    const goodEmp = await api<{ token: string; user: { role: string } }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'employee_pin', employeeCode: 'VIV-1003', secret: '1234' }),
    });
    expect(goodEmp.status).toBe(200);
    expect(goodEmp.data.user.role).toBe('EMPLOYEE');
    employeeToken = goodEmp.data.token;
  });

  it('enforces RBAC on admin endpoints and creates employees with duplicate-code guard', async () => {
    const forbiddenEmpCreate = await api<{ error: string }>(
      '/api/employees',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: 'VIV-9999',
          fullName: 'Unauthorized',
          hireDate: '2026-01-01',
        }),
      },
      employeeToken,
    );
    expect(forbiddenEmpCreate.status).toBe(403);

    const created = await api<{ employee: { id: number; employeeCode: string; fullNameAr: string } }>(
      '/api/employees',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: createdEmpCode,
          fullName: 'Layla Mansour',
          fullNameAr: 'ليلى منصور',
          hireDate: '2026-01-10',
          pin: '5678',
          status: 'ACTIVE',
        }),
      },
      adminToken,
    );
    expect(created.status).toBe(201);
    expect(created.data.employee.employeeCode).toBe(createdEmpCode);
    expect(created.data.employee.fullNameAr).toBe('ليلى منصور');
    createdEmpId = created.data.employee.id;

    const dup = await api<{ error: string }>(
      '/api/employees',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: createdEmpCode,
          fullName: 'Duplicate User',
          hireDate: '2026-01-10',
        }),
      },
      adminToken,
    );
    expect(dup.status).toBe(409);
  });

  it('handles kiosk lookup, check-in, duplicate check-in 409, and check-out', async () => {
    const lookup = await api<{ employee: { fullNameAr: string }; companyNameAr: string }>('/api/kiosk/lookup', {
      method: 'POST',
      body: JSON.stringify({ employeeCode: createdEmpCode, pin: '5678' }),
    });
    expect(lookup.status).toBe(200);
    expect(lookup.data.employee.fullNameAr).toBe('ليلى منصور');
    expect(lookup.data.companyNameAr).toBe('فيفاموس للتقنية');

    const punchInTs = '2026-04-05T07:05:00.000Z'; // 09:05 Cairo
    const checkIn = await api<{ record: { id: number; workDate: string } }>('/api/kiosk/punch', {
      method: 'POST',
      body: JSON.stringify({
        employeeCode: createdEmpCode,
        pin: '5678',
        action: 'CHECK_IN',
        timestampIso: punchInTs,
        isOfflineSync: true,
      }),
    });
    expect(checkIn.status).toBe(200);
    recordIdToCorrect = checkIn.data.record.id;

    const dupCheckIn = await api<{ error: string }>('/api/kiosk/punch', {
      method: 'POST',
      body: JSON.stringify({
        employeeCode: createdEmpCode,
        pin: '5678',
        action: 'CHECK_IN',
        timestampIso: punchInTs,
        isOfflineSync: true,
      }),
    });
    expect(dupCheckIn.status).toBe(409);

    const checkOut = await api<{ record: { workedMinutes: number } }>('/api/kiosk/punch', {
      method: 'POST',
      body: JSON.stringify({
        employeeCode: createdEmpCode,
        pin: '5678',
        action: 'CHECK_OUT',
        timestampIso: '2026-04-05T15:30:00.000Z', // 17:30 Cairo
        isOfflineSync: true,
      }),
    });
    expect(checkOut.status).toBe(200);
    expect(checkOut.data.record.workedMinutes).toBeGreaterThan(400);
  });

  it('deduplicates offline attendance sync queue using clientTxId', async () => {
    const txIdIn = `offline-e2e-in-${Date.now()}`;
    const txIdOut = `offline-e2e-out-${Date.now()}`;
    const payload = {
      transactions: [
        {
          clientTxId: txIdIn,
          employeeId: createdEmpId,
          action: 'CHECK_IN',
          timestampIso: '2026-04-06T07:00:00.000Z',
        },
        {
          clientTxId: txIdOut,
          employeeId: createdEmpId,
          action: 'CHECK_OUT',
          timestampIso: '2026-04-06T15:00:00.000Z',
        },
      ],
    };

    const first = await api<{ results: Array<{ status: string }> }>(
      '/api/attendance/sync',
      { method: 'POST', body: JSON.stringify(payload) },
      adminToken,
    );
    expect(first.status).toBe(200);
    expect(first.data.results[0]?.status).toBe('SYNCED');
    expect(first.data.results[1]?.status).toBe('SYNCED');

    const second = await api<{ results: Array<{ status: string }> }>(
      '/api/attendance/sync',
      { method: 'POST', body: JSON.stringify(payload) },
      adminToken,
    );
    expect(second.status).toBe(200);
    expect(second.data.results[0]?.status).toBe('DEDUPLICATED');
    expect(second.data.results[1]?.status).toBe('DEDUPLICATED');
  });

  it('processes leave and permission approvals and deducts leave balances', async () => {
    const leavesBefore = await api<{
      leaveTypes: Array<{ id: number }>;
      balances: Array<{ employeeId: number; leaveTypeId: number; remainingDays: number }>;
    }>('/api/leaves', {}, adminToken);
    const leaveTypeId = leavesBefore.data.leaveTypes[0]!.id;
    const beforeBal = leavesBefore.data.balances.find(
      (b) => b.employeeId === createdEmpId && b.leaveTypeId === leaveTypeId,
    )!.remainingDays;

    const createLeave = await api<{ request: { id: number } }>(
      '/api/leaves/requests',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeId: createdEmpId,
          leaveTypeId,
          startDate: '2026-04-12',
          endDate: '2026-04-13',
          reason: 'Family travel',
        }),
      },
      adminToken,
    );
    expect(createLeave.status).toBe(201);

    const approveLeave = await api<{ request: { status: string } }>(
      `/api/leaves/requests/${createLeave.data.request.id}/review`,
      { method: 'PATCH', body: JSON.stringify({ status: 'APPROVED' }) },
      adminToken,
    );
    expect(approveLeave.status).toBe(200);
    expect(approveLeave.data.request.status).toBe('APPROVED');

    const leavesAfter = await api<{
      balances: Array<{ employeeId: number; leaveTypeId: number; remainingDays: number }>;
    }>('/api/leaves', {}, adminToken);
    const afterBal = leavesAfter.data.balances.find(
      (b) => b.employeeId === createdEmpId && b.leaveTypeId === leaveTypeId,
    )!.remainingDays;
    expect(afterBal).toBe(beforeBal - 2);

    const createPerm = await api<{ permission: { id: number } }>(
      '/api/permissions',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeId: createdEmpId,
          permissionDate: '2026-04-07',
          permissionType: 'PERSONAL',
          startTime: '09:00',
          endTime: '10:00',
          reason: 'Bank appointment',
        }),
      },
      adminToken,
    );
    expect(createPerm.status).toBe(201);

    const approvePerm = await api<{ permission: { status: string } }>(
      `/api/permissions/${createPerm.data.permission.id}/review`,
      { method: 'PATCH', body: JSON.stringify({ status: 'APPROVED' }) },
      adminToken,
    );
    expect(approvePerm.status).toBe(200);
    expect(approvePerm.data.permission.status).toBe('APPROVED');
  });

  it('generates monthly report with Arabic labels, enforces month closing lock, and allows reopen', async () => {
    const report = await api<{
      companyNameAr: string;
      employees: Array<{ employeeCode: string; fullNameAr: string; presentDays: number }>;
    }>('/api/reports/monthly?year=2026&month=4', {}, adminToken);
    expect(report.status).toBe(200);
    expect(report.data.companyNameAr).toBe('فيفاموس للتقنية');
    const empRow = report.data.employees.find((e) => e.employeeCode === createdEmpCode);
    expect(empRow?.fullNameAr).toBe('ليلى منصور');
    expect(empRow?.presentDays).toBeGreaterThanOrEqual(2);

    const closeRes = await api<{ closing: { status: string } }>(
      '/api/reports/close-month',
      { method: 'POST', body: JSON.stringify({ year: 2026, month: 4 }) },
      adminToken,
    );
    expect(closeRes.status).toBe(200);
    expect(closeRes.data.closing.status).toBe('CLOSED');

    const lockedEdit = await api<{ error: string }>(
      `/api/attendance/${recordIdToCorrect}/correct`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: 'PRESENT', reason: 'Attempt edit while closed' }),
      },
      adminToken,
    );
    expect(lockedEdit.status).toBe(403);

    const reopenRes = await api<{ closing: { status: string } }>(
      '/api/reports/reopen-month',
      { method: 'POST', body: JSON.stringify({ year: 2026, month: 4, reason: 'Payroll correction needed' }) },
      adminToken,
    );
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.data.closing.status).toBe('REOPENED');
  });

  it('exports company backup and purges demo records cleanly', async () => {
    const backup = await api<{ employees: Array<unknown>; schemaVersion: string }>('/api/admin/backup', {}, adminToken);
    expect(backup.status).toBe(200);
    expect(backup.data.schemaVersion).toBe('1.0.0');
    expect(backup.data.employees.length).toBeGreaterThanOrEqual(2);

    const purge = await api<{ ok: boolean }>('/api/admin/purge-demo', { method: 'POST' }, adminToken);
    expect(purge.status).toBe(200);
    expect(purge.data.ok).toBe(true);
  });

  it('validates offline standalone licensing without LICENSE_SERVER_URL and supports signed Ed25519 keys', async () => {
    delete process.env['LICENSE_SERVER_URL'];
    const sysRes = await api<{
      licenseServerConfigured: boolean;
      licenseValidation: {
        valid: boolean;
        mode: string;
        status: string;
        deviceId: string;
        offlineReady: boolean;
      };
    }>('/api/settings/system', {}, adminToken);

    expect(sysRes.status).toBe(200);
    expect(sysRes.data.licenseServerConfigured).toBe(false);
    expect(sysRes.data.licenseValidation.valid).toBe(true);
    expect(sysRes.data.licenseValidation.mode).toBe('OFFLINE_STANDALONE');
    expect(sysRes.data.licenseValidation.status).toBe('ACTIVE');
    expect(sysRes.data.licenseValidation.offlineReady).toBe(true);
    expect(sysRes.data.licenseValidation.deviceId).toMatch(/^PC-/);

    const verifyLocal = await api<{ ok: boolean; licenseValidation: { status: string } }>(
      '/api/settings/license/verify',
      { method: 'POST' },
      adminToken,
    );
    expect(verifyLocal.status).toBe(200);
    expect(verifyLocal.data.ok).toBe(true);
    expect(verifyLocal.data.licenseValidation.status).toBe('ACTIVE');

    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    process.env['LICENSE_PUBLIC_KEY'] = publicKey;

    const { signOfflineLicensePayload, verifyOfflineSignedLicense } = await import('../src/server/licensing.ts');
    const deviceId = sysRes.data.licenseValidation.deviceId;
    const validKey = signOfflineLicensePayload(
      {
        v: 1,
        company: 'Vivamus Tech',
        tier: 'ENTERPRISE',
        maxEmployees: 200,
        deviceId,
        issuedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 86_400_000 * 30).toISOString(),
      },
      privateKey,
    );

    const activateRes = await api<{
      ok: boolean;
      licenseValidation: { mode: string; status: string; valid: boolean };
    }>(
      '/api/settings/license/activate',
      { method: 'POST', body: JSON.stringify({ mode: 'SIGNED_KEY', licenseKey: validKey }) },
      adminToken,
    );
    expect(activateRes.status).toBe(200);
    expect(activateRes.data.ok).toBe(true);
    expect(activateRes.data.licenseValidation.mode).toBe('OFFLINE_SIGNED');
    expect(activateRes.data.licenseValidation.status).toBe('ACTIVE');

    const mismatch = verifyOfflineSignedLicense(validKey, 'PC-OTHER-0000', 1, publicKey);
    expect(mismatch.valid).toBe(false);
    expect(mismatch.status).toBe('DEVICE_MISMATCH');

    const tampered = `${validKey.slice(0, -4)}AAAA`;
    const invalidSig = verifyOfflineSignedLicense(tampered, deviceId, 1, publicKey);
    expect(invalidSig.valid).toBe(false);
    expect(invalidSig.status).toBe('INVALID');

    const resetStandalone = await api<{
      ok: boolean;
      licenseValidation: { mode: string; status: string };
    }>(
      '/api/settings/license/activate',
      { method: 'POST', body: JSON.stringify({ mode: 'STANDALONE' }) },
      adminToken,
    );
    expect(resetStandalone.status).toBe(200);
    expect(resetStandalone.data.licenseValidation.mode).toBe('OFFLINE_STANDALONE');
    expect(resetStandalone.data.licenseValidation.status).toBe('ACTIVE');
    delete process.env['LICENSE_PUBLIC_KEY'];
  });
});
