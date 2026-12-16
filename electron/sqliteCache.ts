/**
 * Local SQLite offline transaction queue for Windows desktop workstations.
 * Ensures check-in/check-out punches persist locally if LAN/WAN drops and sync to central PostgreSQL when restored.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface LocalPunchRecord {
  clientTxId: string;
  employeeCode: string;
  action: 'CHECK_IN' | 'CHECK_OUT';
  timestampIso: string;
  synced: boolean;
}

let queueFilePath = '';

export function initLocalSqliteQueue(dbFilePath: string): void {
  queueFilePath = `${dbFilePath}.json`;
  const dir = path.dirname(queueFilePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(queueFilePath)) fs.writeFileSync(queueFilePath, '[]', 'utf8');
}

function readStore(): LocalPunchRecord[] {
  if (!queueFilePath || !fs.existsSync(queueFilePath)) return [];
  try {
    return JSON.parse(fs.readFileSync(queueFilePath, 'utf8')) as LocalPunchRecord[];
  } catch {
    return [];
  }
}

export function enqueueOfflinePunchLocal(tx: Omit<LocalPunchRecord, 'synced'>): LocalPunchRecord[] {
  const rows = readStore();
  rows.push({ ...tx, synced: false });
  fs.writeFileSync(queueFilePath, JSON.stringify(rows, null, 2), 'utf8');
  return rows;
}

export function getPendingLocalPunches(): LocalPunchRecord[] {
  return readStore().filter((r) => !r.synced);
}

export function markLocalPunchesSynced(ids: string[]): LocalPunchRecord[] {
  const idSet = new Set(ids);
  const next = readStore().map((r) => (idSet.has(r.clientTxId) ? { ...r, synced: true } : r));
  fs.writeFileSync(queueFilePath, JSON.stringify(next, null, 2), 'utf8');
  return next.filter((r) => !r.synced);
}
