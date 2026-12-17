import net from 'node:net';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { employees, systemConfig } from '../db/tables.ts';
import { executeAttendancePunch } from './routes/authAndSetup.ts';

export interface ZKTecoDeviceConfig {
  id: string;
  name: string;
  ip: string;
  port: number;
  commKeyConfigured: boolean;
  syncMode: 'MANUAL_IMPORT' | 'LAN_AGENT';
  enabled: boolean;
  lastCheckedAt: string | null;
  lastTcpReachable: boolean | null;
  lastStatus: 'UNTESTED' | 'SDK_BRIDGE_REQUIRED' | 'DEVICE_UNREACHABLE';
  lastMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ZKTecoTcpTestResult {
  ip: string;
  port: number;
  reachable: boolean;
  latencyMs: number | null;
  protocolStatus: 'SDK_BRIDGE_REQUIRED' | 'DEVICE_UNREACHABLE';
  message: string;
  checkedAt: string;
}

export interface ZKTecoLogInput {
  eventId: string;
  employeeCode: string;
  timestampIso: string;
  action?: 'CHECK_IN' | 'CHECK_OUT';
  punchState?: number | string;
}

export interface ZKTecoImportRowResult {
  eventId: string;
  employeeCode: string;
  action: 'CHECK_IN' | 'CHECK_OUT';
  status: 'IMPORTED' | 'DEDUPLICATED' | 'SKIPPED' | 'FAILED';
  error?: string;
}

function devicesKey(companyId: number): string {
  return `zkteco_devices_${companyId}`;
}

export async function listZKTecoDevices(companyId: number): Promise<ZKTecoDeviceConfig[]> {
  const [row] = await db
    .select()
    .from(systemConfig)
    .where(eq(systemConfig.key, devicesKey(companyId)))
    .limit(1);

  if (!row || !Array.isArray(row.value)) return [];
  return row.value as unknown as ZKTecoDeviceConfig[];
}

async function saveZKTecoDevices(companyId: number, devices: ZKTecoDeviceConfig[]): Promise<void> {
  const key = devicesKey(companyId);
  const existing = await db.select().from(systemConfig).where(eq(systemConfig.key, key)).limit(1);
  if (existing[0]) {
    await db
      .update(systemConfig)
      .set({ value: devices as unknown as Record<string, unknown>, updatedAt: new Date() })
      .where(eq(systemConfig.key, key));
  } else {
    await db.insert(systemConfig).values({
      key,
      value: devices as unknown as Record<string, unknown>,
    });
  }
}

export async function upsertZKTecoDevice(
  companyId: number,
  input: {
    id?: string;
    name: string;
    ip: string;
    port?: number;
    hasCommKey?: boolean;
    syncMode?: 'MANUAL_IMPORT' | 'LAN_AGENT';
    enabled?: boolean;
  },
): Promise<ZKTecoDeviceConfig> {
  const devices = await listZKTecoDevices(companyId);
  const now = new Date().toISOString();
  const port = Math.max(1, Math.min(65535, Math.round(input.port ?? 4370)));

  if (input.id) {
    const idx = devices.findIndex((d) => d.id === input.id);
    if (idx >= 0) {
      const existing = devices[idx]!;
      const updated: ZKTecoDeviceConfig = {
        ...existing,
        name: input.name.trim(),
        ip: input.ip.trim(),
        port,
        commKeyConfigured: input.hasCommKey !== undefined ? Boolean(input.hasCommKey) : existing.commKeyConfigured,
        syncMode: input.syncMode ?? existing.syncMode,
        enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled,
        updatedAt: now,
      };
      devices[idx] = updated;
      await saveZKTecoDevices(companyId, devices);
      return updated;
    }
  }

  const created: ZKTecoDeviceConfig = {
    id: `zk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    ip: input.ip.trim(),
    port,
    commKeyConfigured: Boolean(input.hasCommKey),
    syncMode: input.syncMode ?? 'MANUAL_IMPORT',
    enabled: input.enabled !== false,
    lastCheckedAt: null,
    lastTcpReachable: null,
    lastStatus: 'UNTESTED',
    lastMessage: null,
    createdAt: now,
    updatedAt: now,
  };
  devices.push(created);
  await saveZKTecoDevices(companyId, devices);
  return created;
}

export async function removeZKTecoDevice(companyId: number, deviceId: string): Promise<boolean> {
  const devices = await listZKTecoDevices(companyId);
  const filtered = devices.filter((d) => d.id !== deviceId);
  if (filtered.length === devices.length) return false;
  await saveZKTecoDevices(companyId, filtered);
  return true;
}

/**
 * Tests raw TCP reachability against a ZKTeco terminal IP:port (default 4370).
 * Honest hardware contract: TCP reachability does NOT pretend to authenticate or
 * download binary ZKTime punches without a vendor SDK or LAN bridge service.
 */
export async function testZKTecoTcpReachability(
  ip: string,
  port = 4370,
  timeoutMs = 2500,
): Promise<ZKTecoTcpTestResult> {
  const checkedAt = new Date().toISOString();
  const startedAt = Date.now();

  return await new Promise((resolve) => {
    let settled = false;
    const finish = (res: ZKTecoTcpTestResult) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        // ignore cleanup error
      }
      resolve(res);
    };

    const socket = net.createConnection({ host: ip.trim(), port });
    socket.setTimeout(timeoutMs);

    socket.once('connect', () => {
      const latencyMs = Date.now() - startedAt;
      finish({
        ip: ip.trim(),
        port,
        reachable: true,
        latencyMs,
        protocolStatus: 'SDK_BRIDGE_REQUIRED',
        message: `TCP port ${port} is reachable (${latencyMs}ms). Binary ZKTeco pull requires ZKTeco SDK/LAN agent or CSV/JSON export import.`,
        checkedAt,
      });
    });

    socket.once('timeout', () => {
      finish({
        ip: ip.trim(),
        port,
        reachable: false,
        latencyMs: null,
        protocolStatus: 'DEVICE_UNREACHABLE',
        message: `Connection to ${ip.trim()}:${port} timed out after ${timeoutMs}ms.`,
        checkedAt,
      });
    });

    socket.once('error', (err) => {
      finish({
        ip: ip.trim(),
        port,
        reachable: false,
        latencyMs: null,
        protocolStatus: 'DEVICE_UNREACHABLE',
        message: `TCP connection failed (${err.message}).`,
        checkedAt,
      });
    });
  });
}

export async function recordDeviceReachabilityResult(
  companyId: number,
  deviceId: string,
  result: ZKTecoTcpTestResult,
): Promise<ZKTecoDeviceConfig | null> {
  const devices = await listZKTecoDevices(companyId);
  const idx = devices.findIndex((d) => d.id === deviceId);
  if (idx < 0) return null;

  const updated: ZKTecoDeviceConfig = {
    ...devices[idx]!,
    lastCheckedAt: result.checkedAt,
    lastTcpReachable: result.reachable,
    lastStatus: result.protocolStatus,
    lastMessage: result.message,
    updatedAt: result.checkedAt,
  };
  devices[idx] = updated;
  await saveZKTecoDevices(companyId, devices);
  return updated;
}

export function resolvePunchAction(log: ZKTecoLogInput): 'CHECK_IN' | 'CHECK_OUT' | null {
  if (log.action === 'CHECK_IN' || log.action === 'CHECK_OUT') {
    return log.action;
  }
  const state = String(log.punchState ?? '').trim().toUpperCase();
  if (state === '0' || state === 'IN' || state === 'CHECKIN' || state === 'CHECK_IN' || state === '4') {
    return 'CHECK_IN';
  }
  if (state === '1' || state === 'OUT' || state === 'CHECKOUT' || state === 'CHECK_OUT' || state === '5') {
    return 'CHECK_OUT';
  }
  return null;
}

export async function importZKTecoLogs(params: {
  companyId: number;
  deviceId: string;
  actorUserId: number;
  logs: ZKTecoLogInput[];
}): Promise<{
  importedCount: number;
  deduplicatedCount: number;
  skippedCount: number;
  failedCount: number;
  results: ZKTecoImportRowResult[];
}> {
  const { companyId, deviceId, actorUserId, logs } = params;
  const companyEmps = await db
    .select({ id: employees.id, employeeCode: employees.employeeCode })
    .from(employees)
    .where(eq(employees.companyId, companyId));

  const codeMap = new Map(companyEmps.map((e) => [e.employeeCode.trim().toUpperCase(), e.id]));
  const sortedLogs = [...logs].sort(
    (a, b) => new Date(a.timestampIso).getTime() - new Date(b.timestampIso).getTime(),
  );

  const results: ZKTecoImportRowResult[] = [];
  let importedCount = 0;
  let deduplicatedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const row of sortedLogs) {
    const code = row.employeeCode.trim().toUpperCase();
    const action = resolvePunchAction(row);
    if (!action) {
      skippedCount += 1;
      results.push({
        eventId: row.eventId,
        employeeCode: code,
        action: 'CHECK_IN',
        status: 'SKIPPED',
        error: 'Unsupported ZKTeco punch state',
      });
      continue;
    }

    const empId = codeMap.get(code);
    if (!empId) {
      failedCount += 1;
      results.push({
        eventId: row.eventId,
        employeeCode: code,
        action,
        status: 'FAILED',
        error: `Unknown employee code ${code}`,
      });
      continue;
    }

    const ts = new Date(row.timestampIso);
    if (Number.isNaN(ts.getTime())) {
      failedCount += 1;
      results.push({
        eventId: row.eventId,
        employeeCode: code,
        action,
        status: 'FAILED',
        error: 'Invalid punch timestamp',
      });
      continue;
    }

    const clientTxId = `zkteco:${deviceId}:${row.eventId.trim()}`;
    try {
      const punch = await executeAttendancePunch({
        companyId,
        employeeId: empId,
        action,
        timestamp: ts,
        syncSource: 'KIOSK',
        clientTxId,
        actorUserId,
        deviceInfo: `ZKTeco (${deviceId})`,
      });
      if (punch.deduplicated) {
        deduplicatedCount += 1;
        results.push({ eventId: row.eventId, employeeCode: code, action, status: 'DEDUPLICATED' });
      } else {
        importedCount += 1;
        results.push({ eventId: row.eventId, employeeCode: code, action, status: 'IMPORTED' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Punch import failed';
      if (msg === 'DUPLICATE_CHECK_IN' || msg === 'DUPLICATE_CHECK_OUT') {
        deduplicatedCount += 1;
        results.push({ eventId: row.eventId, employeeCode: code, action, status: 'DEDUPLICATED' });
      } else {
        failedCount += 1;
        results.push({ eventId: row.eventId, employeeCode: code, action, status: 'FAILED', error: msg });
      }
    }
  }

  return {
    importedCount,
    deduplicatedCount,
    skippedCount,
    failedCount,
    results,
  };
}
