export interface QueuedPunchTx {
  clientTxId: string;
  employeeId?: number;
  employeeCode?: string;
  pin?: string;
  action: 'CHECK_IN' | 'CHECK_OUT';
  timestampIso: string;
  mode: 'PORTAL' | 'KIOSK';
}

const STORAGE_KEY = 'vivamus_offline_punch_queue_v1';

export function getOfflineQueue(): QueuedPunchTx[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflinePunch(tx: QueuedPunchTx): QueuedPunchTx[] {
  const current = getOfflineQueue();
  const next = [...current, tx];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function clearSyncedFromQueue(clientTxIds: string[]): QueuedPunchTx[] {
  const idSet = new Set(clientTxIds);
  const next = getOfflineQueue().filter((item) => !idSet.has(item.clientTxId));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}
