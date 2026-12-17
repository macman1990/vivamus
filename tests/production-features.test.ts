import fs from 'node:fs';
import http, { type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vivamus-prod-'));
const tempDbPath = path.join(tempDir, 'prod-test.db');
const tempBackupDir = path.join(tempDir, 'backups');
const tempLogDir = path.join(tempDir, 'logs');

process.env['DB_MODE'] = 'sqlite';
process.env['SQLITE_DB_PATH'] = tempDbPath;
process.env['BACKUP_DIR'] = tempBackupDir;
process.env['LOG_DIR'] = tempLogDir;
process.env['NODE_ENV'] = 'production';
process.env['VITEST'] = 'true';
process.env['ALLOWED_LAN_ORIGINS'] = 'https://192.168.10.50:3000,http://hr.vivamus.lan:3000';
delete process.env['SQL_HOST'];

let server: Server;
let baseUrl = '';
let adminToken = '';
let empToken = '';
let createdEmpId = 0;
let createdRecId = 0;
let zkDeviceId = '';

async function api<T>(urlPath: string, opts: RequestInit = {}, token?: string): Promise<{ status: number; data: T; headers: Headers }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as T) : ({} as T);
  return { status: res.status, data, headers: res.headers };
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

  const setup = await api<{ token: string }>('/api/setup/initialize', {
    method: 'POST',
    body: JSON.stringify({
      companyName: 'Vivamus LAN Co',
      companyNameAr: 'فيفاموس',
      timezone: 'Africa/Cairo',
      workingDays: [0, 1, 2, 3, 4],
      standardDailyHours: 8,
      defaultGraceMinutes: 15,
      defaultBreakMinutes: 60,
      adminName: 'Root Admin',
      adminEmail: 'root@vivamus.lan',
      adminPassword: 'AdminPassword123!',
      departmentName: 'Operations',
      departmentCode: 'OPS',
      shiftName: 'Day Shift',
      shiftStartTime: '09:00',
      shiftEndTime: '17:00',
      loadDemoData: false,
    }),
  });
  adminToken = setup.data.token;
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

describe('Vivamus Master Production Readiness Suite', () => {
  it('enforces LAN_SERVER same-origin Electron LAN_CLIENT flow, strict cross-origin allowlist, and packaged STANDALONE CORS rules', async () => {
    const { isOriginAllowedForLanCors, isSameServerOrigin, createApp } = await import('../server.ts');

    // 1. Production + embedded desktop + localhost / 127.0.0.1 / [::1] => allowed
    expect(isOriginAllowedForLanCors('http://localhost:51234', true, true)).toBe(true);
    expect(isOriginAllowedForLanCors('http://127.0.0.1:51234', true, true)).toBe(true);
    expect(isOriginAllowedForLanCors('http://[::1]:51234', true, true)).toBe(true);

    // 2. Production + embedded desktop + external origin => rejected
    expect(isOriginAllowedForLanCors('https://evil-attacker.example', true, true)).toBe(false);

    // 3. Production + non-embedded mode + unlisted cross-origin loopback => rejected
    expect(isOriginAllowedForLanCors('http://127.0.0.1:51234', true, false)).toBe(false);
    expect(isOriginAllowedForLanCors('http://localhost:51234', true, false)).toBe(false);

    // 4. Same-origin helper checks (Electron LAN_CLIENT / mobile PWA loaded from central server URL)
    expect(isSameServerOrigin('http://192.168.1.7:3000', '192.168.1.7:3000', 'http')).toBe(true);
    expect(isSameServerOrigin('https://192.168.1.7:3000', '192.168.1.7:3000', 'https')).toBe(true);
    expect(isSameServerOrigin('http://192.168.1.7:3000', '192.168.1.7:3000', 'https')).toBe(false);
    expect(isSameServerOrigin('http://192.168.1.99:3000', '192.168.1.7:3000', 'http')).toBe(false);
    expect(isSameServerOrigin('http://192.168.1.7:3000', 'user@192.168.1.7:3000', 'http')).toBe(false);

    // 5. Production + LAN mode + configured cross-origin LAN origin => allowed (HTTP end-to-end)
    const allowed = await api<{ status: string; backupSummary: { totalBackups: number } }>('/api/health', {
      headers: { Origin: 'https://192.168.10.50:3000' },
    });
    expect(allowed.status).toBe(200);
    expect(allowed.data.status).toBe('ok');
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://192.168.10.50:3000');

    // 6. Production + LAN mode + unlisted external, cross-origin LAN, or unlisted loopback => rejected (HTTP end-to-end)
    const blockedExternal = await api<{ error: string }>('/api/health', {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    expect(blockedExternal.status).toBe(403);

    const blockedCrossLan = await api<{ error: string }>('/api/health', {
      headers: { Origin: 'http://192.168.1.99:8080' },
    });
    expect(blockedCrossLan.status).toBe(403);

    const blockedLoopbackInLan = await api<{ error: string }>('/api/health', {
      headers: { Origin: 'http://127.0.0.1:54321' },
    });
    expect(blockedLoopbackInLan.status).toBe(403);

    // 7. Central LAN_SERVER end-to-end with empty ALLOWED_LAN_ORIGINS simulating Electron LAN_CLIENT at http://192.168.1.7:3000
    const prevAllowed = process.env['ALLOWED_LAN_ORIGINS'];
    const prevPublic = process.env['LAN_PUBLIC_URL'];
    const prevEmbeddedForLan = process.env['VIVAMUS_EMBEDDED_DESKTOP'];
    delete process.env['ALLOWED_LAN_ORIGINS'];
    delete process.env['LAN_PUBLIC_URL'];
    delete process.env['VIVAMUS_EMBEDDED_DESKTOP'];

    const lanApp = await createApp();
    let lanSrv: Server | null = null;
    try {
      const lanBaseUrl = await new Promise<string>((resolve) => {
        lanSrv = lanApp.listen(0, '127.0.0.1', () => {
          const addr = lanSrv!.address();
          resolve(typeof addr !== 'string' && addr ? `http://127.0.0.1:${addr.port}` : '');
        });
      });

      const rawPost = (
        urlStr: string,
        headers: Record<string, string>,
        bodyObj: unknown,
      ): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> =>
        new Promise((resolve, reject) => {
          const u = new URL(urlStr);
          const payload = JSON.stringify(bodyObj);
          const req = http.request(
            {
              hostname: u.hostname,
              port: Number(u.port),
              path: u.pathname,
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Content-Length': String(Buffer.byteLength(payload)),
                ...headers,
              },
            },
            (res) => {
              let data = '';
              res.on('data', (chunk) => {
                data += chunk;
              });
              res.on('end', () => {
                resolve({ status: res.statusCode ?? 0, headers: res.headers, body: data });
              });
            },
          );
          req.on('error', reject);
          req.write(payload);
          req.end();
        });

      // Same-origin POST login on Central Server http://192.168.1.7:3000 (Origin matches Host) => succeeds (200)
      const sameOriginLogin = await rawPost(
        `${lanBaseUrl}/api/auth/login`,
        {
          'X-Requested-With': 'VivamusApp',
          Host: '192.168.1.7:3000',
          Origin: 'http://192.168.1.7:3000',
        },
        {
          mode: 'email_password',
          email: 'root@vivamus.lan',
          secret: 'AdminPassword123!',
        },
      );
      expect(sameOriginLogin.status).toBe(200);
      expect(sameOriginLogin.headers['access-control-allow-origin']).toBe('http://192.168.1.7:3000');

      // Cross-origin POST login from different LAN origin when allowlist empty => blocked (403)
      const crossOriginBlocked = await rawPost(
        `${lanBaseUrl}/api/auth/login`,
        {
          Host: '192.168.1.7:3000',
          Origin: 'http://192.168.1.99:3000',
        },
        {
          mode: 'email_password',
          email: 'root@vivamus.lan',
          secret: 'AdminPassword123!',
        },
      );
      expect(crossOriginBlocked.status).toBe(403);

      // Protocol downgrade cross-origin (http Origin against https server) => blocked (403)
      const downgradeBlocked = await rawPost(
        `${lanBaseUrl}/api/auth/login`,
        {
          Host: '192.168.1.7:3000',
          'X-Forwarded-Proto': 'https',
          Origin: 'http://192.168.1.7:3000',
        },
        {
          mode: 'email_password',
          email: 'root@vivamus.lan',
          secret: 'AdminPassword123!',
        },
      );
      expect(downgradeBlocked.status).toBe(403);
    } finally {
      if (prevAllowed !== undefined) process.env['ALLOWED_LAN_ORIGINS'] = prevAllowed;
      if (prevPublic !== undefined) process.env['LAN_PUBLIC_URL'] = prevPublic;
      if (prevEmbeddedForLan !== undefined) process.env['VIVAMUS_EMBEDDED_DESKTOP'] = prevEmbeddedForLan;
      if (lanSrv) {
        await new Promise<void>((resolve) => lanSrv!.close(() => resolve()));
      }
    }

    // Verify app: protocol continues to be allowed
    expect(isOriginAllowedForLanCors('app://vivamus', true, false)).toBe(true);

    // 8. End-to-end HTTP check simulating packaged Electron STANDALONE ensureStandaloneUrl() with explicit { embeddedDesktop: true }
    const prevEmbedded = process.env['VIVAMUS_EMBEDDED_DESKTOP'];
    delete process.env['VIVAMUS_EMBEDDED_DESKTOP'];
    const embeddedApp = await createApp({ embeddedDesktop: true });
    let embeddedSrv: Server | null = null;
    try {
      const embeddedBaseUrl = await new Promise<string>((resolve) => {
        embeddedSrv = embeddedApp.listen(0, '127.0.0.1', () => {
          const addr = embeddedSrv!.address();
          resolve(typeof addr !== 'string' && addr ? `http://127.0.0.1:${addr.port}` : '');
        });
      });

      const loopbackRes = await fetch(`${embeddedBaseUrl}/api/setup/status`, {
        headers: { Origin: embeddedBaseUrl },
      });
      expect(loopbackRes.status).toBe(200);
      expect(loopbackRes.headers.get('access-control-allow-origin')).toBe(embeddedBaseUrl);

      const localhostOrigin = embeddedBaseUrl.replace('127.0.0.1', 'localhost');
      const localhostRes = await fetch(`${embeddedBaseUrl}/api/setup/status`, {
        headers: { Origin: localhostOrigin },
      });
      expect(localhostRes.status).toBe(200);
      expect(localhostRes.headers.get('access-control-allow-origin')).toBe(localhostOrigin);

      const externalInEmbeddedRes = await fetch(`${embeddedBaseUrl}/api/setup/status`, {
        headers: { Origin: 'https://evil-attacker.example' },
      });
      expect(externalInEmbeddedRes.status).toBe(403);
    } finally {
      if (prevEmbedded === undefined) {
        delete process.env['VIVAMUS_EMBEDDED_DESKTOP'];
      } else {
        process.env['VIVAMUS_EMBEDDED_DESKTOP'] = prevEmbedded;
      }
      if (embeddedSrv) {
        await new Promise<void>((resolve) => embeddedSrv!.close(() => resolve()));
      }
    }
  });

  it('supports employee creation, server-side pagination, deactivation, and reactivation', async () => {
    const c1 = await api<{ employee: { id: number } }>(
      '/api/employees',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: 'LAN-101',
          fullName: 'Tariq Hassan',
          hireDate: '2026-01-05',
          pin: '1122',
          status: 'ACTIVE',
        }),
      },
      adminToken,
    );
    expect(c1.status).toBe(201);
    createdEmpId = c1.data.employee.id;

    await api(
      '/api/employees',
      {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: 'LAN-102',
          fullName: 'Mona Adel',
          hireDate: '2026-01-06',
          pin: '2233',
          status: 'ACTIVE',
        }),
      },
      adminToken,
    );

    const page1 = await api<{
      employees: Array<{ employeeCode: string }>;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>('/api/employees?page=1&limit=1', {}, adminToken);
    expect(page1.status).toBe(200);
    expect(page1.data.employees.length).toBe(1);
    expect(page1.data.pagination.total).toBe(2);
    expect(page1.data.pagination.totalPages).toBe(2);

    const archRes = await api<{ employee: { status: string } }>(
      `/api/employees/${createdEmpId}/archive`,
      { method: 'POST' },
      adminToken,
    );
    expect(archRes.status).toBe(200);
    expect(archRes.data.employee.status).toBe('TERMINATED');

    const reactivateRes = await api<{ employee: { status: string } }>(
      `/api/employees/${createdEmpId}/reactivate`,
      { method: 'POST' },
      adminToken,
    );
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.data.employee.status).toBe('ACTIVE');
  });

  it('allows employee self-service PIN change, revokes old tokens, and authenticates new PIN', async () => {
    const login = await api<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ mode: 'employee_pin', employeeCode: 'LAN-101', secret: '1122' }),
    });
    expect(login.status).toBe(200);
    const oldToken = login.data.token;

    const changeRes = await api<{ ok: boolean; token: string }>(
      '/api/auth/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ currentSecret: '1122', newSecret: '7788' }),
      },
      oldToken,
    );
    expect(changeRes.status).toBe(200);
    expect(changeRes.data.ok).toBe(true);
    empToken = changeRes.data.token;

    // Prior token must now be revoked
    const staleCheck = await api<{ error: string }>('/api/auth/me', {}, oldToken);
    expect(staleCheck.status).toBe(401);

    // Old PIN should fail kiosk lookup, new PIN should succeed
    const oldKiosk = await api<{ error: string }>('/api/kiosk/lookup', {
      method: 'POST',
      body: JSON.stringify({ employeeCode: 'LAN-101', pin: '1122' }),
    });
    expect(oldKiosk.status).toBe(401);

    const newKiosk = await api<{ employee: { employeeCode: string } }>('/api/kiosk/lookup', {
      method: 'POST',
      body: JSON.stringify({ employeeCode: 'LAN-101', pin: '7788' }),
    });
    expect(newKiosk.status).toBe(200);
    expect(newKiosk.data.employee.employeeCode).toBe('LAN-101');
  });

  it('computes FLEXIBLE shift attendance without marking late arrival', async () => {
    const { calculateAttendanceMetrics } = await import('../src/server/attendanceEngine.ts');
    const flexShift = {
      id: 99,
      name: 'Flexible Tech Shift',
      shiftType: 'FLEXIBLE' as const,
      startTime: '09:00',
      endTime: '17:00',
      isOvernight: false,
      breakMinutes: 30,
      graceMinutes: 15,
      expectedHours: 7,
      overtimeEnabled: true,
      overtimeStartAfterMinutes: 30,
      applicableDays: [0, 1, 2, 3, 4],
    };

    // Employee arrives at 11:30 Cairo (09:30 UTC), works until 20:00 Cairo (18:00 UTC) => 8.5h - 0.5h break = 8h = 480m
    // Expected = 7h (420m) => 0 lateMinutes, 60m overtime
    const metrics = calculateAttendanceMetrics({
      workDate: '2026-04-07',
      checkInAt: new Date('2026-04-07T09:30:00.000Z'),
      checkOutAt: new Date('2026-04-07T18:00:00.000Z'),
      shift: flexShift,
      timeZone: 'Africa/Cairo',
    });

    expect(metrics.lateMinutes).toBe(0);
    expect(metrics.workedMinutes).toBe(480);
    expect(metrics.overtimeMinutes).toBe(60);
    expect(metrics.status).toBe('OVERTIME');
  });

  it('enforces office GPS geofencing strict block vs inside check-in and flags warning mode', async () => {
    // Enable strict geofence centered in Cairo
    const patchGeo = await api<{ policy: { enabled: boolean; enforceStrict: boolean } }>(
      '/api/settings/geofence',
      {
        method: 'PATCH',
        body: JSON.stringify({
          enabled: true,
          enforceStrict: true,
          centerLat: 30.04442,
          centerLng: 31.235712,
          radiusMeters: 200,
          maxAccuracyMeters: 250,
          allowKioskWithoutGps: true,
        }),
      },
      adminToken,
    );
    expect(patchGeo.status).toBe(200);
    expect(patchGeo.data.policy.enabled).toBe(true);

    const statusRes = await api<{ enabled: boolean; enforceStrict: boolean }>(
      '/api/attendance/geofence-status',
      {},
      empToken,
    );
    expect(statusRes.status).toBe(200);
    expect(statusRes.data.enabled).toBe(true);
    expect(statusRes.data.enforceStrict).toBe(true);

    // Outside geofence (~10 km away) must be rejected in strict mode
    const blockedPunch = await api<{ error: string }>(
      '/api/attendance/check-in',
      {
        method: 'POST',
        body: JSON.stringify({
          clientTxId: 'geo-fail-1',
          latitude: 30.15,
          longitude: 31.35,
          accuracyMeters: 25,
        }),
      },
      empToken,
    );
    expect(blockedPunch.status).toBe(403);
    expect(blockedPunch.data.error).toContain('Outside office geofence');

    // Inside geofence (~40m away) succeeds
    const okPunch = await api<{ record: { id: number }; geofence: { status: string } }>(
      '/api/attendance/check-in',
      {
        method: 'POST',
        body: JSON.stringify({
          clientTxId: 'geo-ok-1',
          latitude: 30.0446,
          longitude: 31.2358,
          accuracyMeters: 20,
        }),
      },
      empToken,
    );
    expect(okPunch.status).toBe(200);
    expect(okPunch.data.geofence.status).toBe('INSIDE');
    createdRecId = okPunch.data.record.id;

    // Disable strict geofence so offline/manual checks stay smooth
    await api(
      '/api/settings/geofence',
      {
        method: 'PATCH',
        body: JSON.stringify({
          enabled: false,
          enforceStrict: false,
          centerLat: 30.04442,
          centerLng: 31.235712,
          radiusMeters: 200,
          maxAccuracyMeters: 250,
          allowKioskWithoutGps: true,
        }),
      },
      adminToken,
    );
  });

  it('supports overtime review (approve/reject) and attendance history pagination + exceptions feed', async () => {
    const approve = await api<{ record: { overtimeMinutes: number } }>(
      `/api/attendance/${createdRecId}/overtime-review`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          decision: 'APPROVE',
          approvedMinutes: 90,
          reason: 'Emergency server deployment',
        }),
      },
      adminToken,
    );
    expect(approve.status).toBe(200);
    expect(approve.data.record.overtimeMinutes).toBe(90);

    const reject = await api<{ record: { overtimeMinutes: number } }>(
      `/api/attendance/${createdRecId}/overtime-review`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          decision: 'REJECT',
          reason: 'Not pre-authorized',
        }),
      },
      adminToken,
    );
    expect(reject.status).toBe(200);
    expect(reject.data.record.overtimeMinutes).toBe(0);

    const hist = await api<{
      records: Array<{ id: number }>;
      pagination: { page: number; total: number };
    }>('/api/attendance/history?page=1&limit=10', {}, adminToken);
    expect(hist.status).toBe(200);
    expect(hist.data.records.length).toBeGreaterThanOrEqual(1);

    const exc = await api<{ exceptions: Array<unknown> }>('/api/attendance/exceptions', {}, adminToken);
    expect(exc.status).toBe(200);
    expect(Array.isArray(exc.data.exceptions)).toBe(true);
  });

  it('registers ZKTeco devices, reports honest TCP failure on closed port, and imports logs idempotently', async () => {
    const add = await api<{ device: { id: string } }>(
      '/api/integrations/zkteco/devices',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'Warehouse Terminal',
          ip: '127.0.0.1',
          port: 43999,
          syncMode: 'MANUAL_IMPORT',
          enabled: true,
        }),
      },
      adminToken,
    );
    expect(add.status).toBe(201);
    zkDeviceId = add.data.device.id;

    const tcpTest = await api<{ test: { reachable: boolean; protocolStatus: string } }>(
      '/api/integrations/zkteco/test',
      {
        method: 'POST',
        body: JSON.stringify({ deviceId: zkDeviceId }),
      },
      adminToken,
    );
    expect(tcpTest.status).toBe(200);
    expect(tcpTest.data.test.reachable).toBe(false);
    expect(tcpTest.data.test.protocolStatus).toBe('DEVICE_UNREACHABLE');

    const logsPayload = {
      deviceId: zkDeviceId,
      logs: [
        {
          eventId: 'zk-ev-1',
          employeeCode: 'LAN-102',
          timestampIso: '2026-04-08T07:00:00.000Z',
          punchState: 0,
        },
        {
          eventId: 'zk-ev-2',
          employeeCode: 'LAN-102',
          timestampIso: '2026-04-08T15:10:00.000Z',
          punchState: 1,
        },
      ],
    };

    const firstImport = await api<{ importedCount: number; deduplicatedCount: number }>(
      '/api/integrations/zkteco/import',
      { method: 'POST', body: JSON.stringify(logsPayload) },
      adminToken,
    );
    expect(firstImport.status).toBe(200);
    expect(firstImport.data.importedCount).toBe(2);

    const secondImport = await api<{ importedCount: number; deduplicatedCount: number }>(
      '/api/integrations/zkteco/import',
      { method: 'POST', body: JSON.stringify(logsPayload) },
      adminToken,
    );
    expect(secondImport.status).toBe(200);
    expect(secondImport.data.importedCount).toBe(0);
    expect(secondImport.data.deduplicatedCount).toBe(2);
  });

  it('creates WAL-safe backups, verifies integrity, and restores safely with rollback snapshot', async () => {
    const run1 = await api<{ backup: { fileName: string; integrityOk: boolean } }>(
      '/api/admin/backups/run',
      { method: 'POST', body: JSON.stringify({ label: 'ci-check' }) },
      adminToken,
    );
    expect(run1.status).toBe(201);
    expect(run1.data.backup.integrityOk).toBe(true);
    const fileName = run1.data.backup.fileName;

    const verify = await api<{ verification: { valid: boolean; sha256Matches: boolean; integrityOk: boolean } }>(
      '/api/admin/backups/verify',
      { method: 'POST', body: JSON.stringify({ fileName }) },
      adminToken,
    );
    expect(verify.status).toBe(200);
    expect(verify.data.verification.valid).toBe(true);
    expect(verify.data.verification.sha256Matches).toBe(true);
    expect(verify.data.verification.integrityOk).toBe(true);

    // Prevent path traversal in verify endpoint
    const traversal = await api<{ error: string }>(
      '/api/admin/backups/verify',
      { method: 'POST', body: JSON.stringify({ fileName: '../evil.db' }) },
      adminToken,
    );
    expect(traversal.status).toBe(400);

    const restore = await api<{ restored: boolean; safetyBackupFile: string }>(
      '/api/admin/backups/restore',
      { method: 'POST', body: JSON.stringify({ fileName }) },
      adminToken,
    );
    expect(restore.status).toBe(200);
    expect(restore.data.restored).toBe(true);
    expect(restore.data.safetyBackupFile).toContain('pre-restore');
  });

  it('audits SQLite-to-PostgreSQL snapshot counts & row normalization across all 20 tables', async () => {
    const { inspectSqliteSnapshot, normalizeSqliteRowForPg, MIGRATION_TABLES } = await import(
      '../scripts/migrate-sqlite-to-postgres.ts'
    );
    const summary = inspectSqliteSnapshot(tempDbPath);
    expect(summary.integrityOk).toBe(true);
    expect(MIGRATION_TABLES.length).toBe(20);
    expect(summary.counts['companies']).toBe(1);
    expect(summary.counts['employees']).toBeGreaterThanOrEqual(2);

    const empSpec = MIGRATION_TABLES.find((t) => t.name === 'employees')!;
    const normalized = normalizeSqliteRowForPg(
      {
        id: 1,
        is_demo: 0,
        created_at: 1765920000000,
        weekly_working_days: '[0,1,2,3,4]',
      },
      empSpec,
    );
    expect(normalized['is_demo']).toBe(false);
    expect(typeof normalized['created_at']).toBe('string');
    expect(normalized['weekly_working_days']).toBe('[0,1,2,3,4]');
  });
});
