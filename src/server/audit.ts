import { db } from '../db/index.ts';
import { auditLogs, notifications } from '../db/tables.ts';

export async function recordAudit(params: {
  companyId: number | null;
  actorUserId: number | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string | number;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  reason?: string | null;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      companyId: params.companyId,
      actorUserId: params.actorUserId,
      actorName: params.actorName,
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId),
      oldValues: params.oldValues ?? null,
      newValues: params.newValues ?? null,
      reason: params.reason ?? null,
      ipAddress: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function createNotification(params: {
  companyId: number;
  targetUserId?: number | null;
  targetRole?: string | null;
  title: string;
  titleAr?: string;
  message: string;
  messageAr?: string;
  category: 'LEAVE' | 'PERMISSION' | 'ATTENDANCE' | 'SHIFT' | 'SYSTEM';
  referenceType?: string;
  referenceId?: number;
}): Promise<void> {
  try {
    await db.insert(notifications).values({
      companyId: params.companyId,
      targetUserId: params.targetUserId ?? null,
      targetRole: params.targetRole ?? null,
      title: params.title,
      titleAr: params.titleAr ?? params.title,
      message: params.message,
      messageAr: params.messageAr ?? params.message,
      category: params.category,
      referenceType: params.referenceType ?? null,
      referenceId: params.referenceId ?? null,
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}
