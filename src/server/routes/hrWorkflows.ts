import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db, isSqliteMode, runInDbTransaction } from '../../db/index.ts';
import {
  attendanceRecords,
  auditLogs,
  companies,
  companySettings,
  departments,
  employees,
  holidays,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  monthlyClosings,
  notifications,
  permissionRequests,
  shifts,
  systemConfig,
  users,
} from '../../db/tables.ts';
import {
  isEmployeeIdentityValid,
  isSupervisorScopeValid,
  requireAuth,
  requireCompany,
  requireRole,
  type AuthRequest,
  type AuthenticatedContext,
} from '../../middleware/auth.ts';
import { hashSecret } from '../security.ts';
import { revokeUserSessions } from '../sessionStore.ts';
import { generateMonthlyReport } from '../reportService.ts';
import { createNotification, recordAudit } from '../audit.ts';
import { ensureDefaultLeaveTypes, purgeDemoData, seedVivamusDemoData } from '../demoSeeder.ts';
import {
  generateStandaloneLicenseKey,
  getOrCreateInstallationDeviceId,
  validateCompanyLicense,
  verifyOfflineSignedLicense,
} from '../licensing.ts';
import {
  createDatabaseBackup,
  getBackupStatusSummary,
  listBackups,
  resolveSafeBackupPath,
  restoreFromBackup,
  verifyBackupArchive,
} from '../backupService.ts';
import { getGeofencePolicy, saveGeofencePolicy } from '../geofence.ts';
import {
  importZKTecoLogs,
  listZKTecoDevices,
  recordDeviceReachabilityResult,
  removeZKTecoDevice,
  testZKTecoTcpReachability,
  upsertZKTecoDevice,
} from '../zktecoAdapter.ts';

export const hrWorkflowsRouter = Router();

hrWorkflowsRouter.use(requireAuth, requireCompany);

function isNotificationVisibleToUser(
  n: { targetUserId: number | null; targetRole: string | null },
  authCtx: AuthenticatedContext,
): boolean {
  return (
    n.targetUserId === authCtx.userId ||
    (!n.targetUserId &&
      (n.targetRole === authCtx.role ||
        (authCtx.role === 'SUPER_ADMIN' && n.targetRole === 'HR_MANAGER')))
  );
}

// ==================== LEAVES ====================
hrWorkflowsRouter.get('/leaves', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const year = Number(req.query['year']) || new Date().getFullYear();

    await ensureDefaultLeaveTypes(companyId);

    const ltRows = await db.select().from(leaveTypes).where(eq(leaveTypes.companyId, companyId));
    let empRows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        fullNameAr: employees.fullNameAr,
        departmentId: employees.departmentId,
      })
      .from(employees)
      .where(eq(employees.companyId, companyId));

    if (authCtx.role === 'EMPLOYEE') {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    } else if (authCtx.role === 'SUPERVISOR') {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
    }

    const allowedIds = new Set(empRows.map((e) => e.id));
    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const ltMap = new Map(ltRows.map((lt) => [lt.id, lt]));

    const reqRows = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.companyId, companyId))
      .orderBy(desc(leaveRequests.createdAt));

    const balRows = await db
      .select()
      .from(leaveBalances)
      .where(and(eq(leaveBalances.companyId, companyId), eq(leaveBalances.year, year)));

    res.json({
      leaveTypes: ltRows,
      requests: reqRows
        .filter((r) => allowedIds.has(r.employeeId))
        .map((r) => ({
          ...r,
          employeeCode: empMap.get(r.employeeId)?.employeeCode ?? '',
          employeeName: empMap.get(r.employeeId)?.fullName ?? '',
          employeeNameAr: empMap.get(r.employeeId)?.fullNameAr ?? '',
          leaveTypeName: ltMap.get(r.leaveTypeId)?.name ?? '',
          leaveTypeNameAr: ltMap.get(r.leaveTypeId)?.nameAr ?? '',
          leaveColor: ltMap.get(r.leaveTypeId)?.color ?? '#2563EB',
        })),
      balances: balRows
        .filter((b) => allowedIds.has(b.employeeId))
        .map((b) => ({
          ...b,
          employeeCode: empMap.get(b.employeeId)?.employeeCode ?? '',
          employeeName: empMap.get(b.employeeId)?.fullName ?? '',
          employeeNameAr: empMap.get(b.employeeId)?.fullNameAr ?? empMap.get(b.employeeId)?.fullName ?? '',
          leaveTypeName: ltMap.get(b.leaveTypeId)?.name ?? '',
          leaveTypeNameAr: ltMap.get(b.leaveTypeId)?.nameAr ?? ltMap.get(b.leaveTypeId)?.name ?? '',
          remainingDays:
            Number(b.initialDays) + Number(b.accumulatedDays) - Number(b.usedDays),
        })),
    });
  } catch (err) {
    console.error('Leaves GET error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load leave records' });
  }
});

const leaveReqSchema = z.object({
  employeeId: z.number().int().positive().optional(),
  leaveTypeId: z.number().int().positive(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().min(3).max(400),
  attachmentName: z.string().max(160).optional(),
});

hrWorkflowsRouter.post('/leaves/requests', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const parsed = leaveReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid leave request payload' });
      return;
    }

    const d = parsed.data;
    if (authCtx.role === 'EMPLOYEE' && d.employeeId && d.employeeId !== authCtx.employeeId) {
      res.status(403).json({ error: 'Forbidden: Cannot submit leave requests for another employee' });
      return;
    }

    const targetEmpId =
      authCtx.role === 'EMPLOYEE' ? authCtx.employeeId : (d.employeeId ?? authCtx.employeeId);
    if (!targetEmpId) {
      res.status(400).json({ error: 'Employee is required' });
      return;
    }

    const [emp] = await db
      .select()
      .from(employees)
      .where(and(eq(employees.id, targetEmpId), eq(employees.companyId, companyId)))
      .limit(1);

    if (!emp) {
      res.status(404).json({ error: 'Employee not found in this company' });
      return;
    }

    if (authCtx.role === 'SUPERVISOR' && emp.departmentId !== authCtx.supervisorDepartmentId) {
      res.status(403).json({ error: 'Forbidden: Target employee is outside your assigned department' });
      return;
    }

    const [lt] = await db
      .select({ id: leaveTypes.id })
      .from(leaveTypes)
      .where(and(eq(leaveTypes.id, d.leaveTypeId), eq(leaveTypes.companyId, companyId)))
      .limit(1);
    if (!lt) {
      res.status(400).json({ error: 'Invalid leave type for this company' });
      return;
    }

    const startMs = new Date(`${d.startDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${d.endDate}T00:00:00Z`).getTime();
    if (endMs < startMs) {
      res.status(400).json({ error: 'End date cannot be earlier than start date' });
      return;
    }
    const totalDays = Math.floor((endMs - startMs) / 86400000) + 1;

    const [created] = await db
      .insert(leaveRequests)
      .values({
        companyId,
        employeeId: targetEmpId,
        leaveTypeId: d.leaveTypeId,
        startDate: d.startDate,
        endDate: d.endDate,
        totalDays: totalDays.toFixed(2),
        reason: d.reason,
        attachmentName: d.attachmentName || null,
        status: 'PENDING',
      })
      .returning();

    await createNotification({
      companyId,
      targetRole: 'HR_MANAGER',
      title: `New leave request from ${emp.fullName}`,
      titleAr: `طلب إجازة جديد من ${emp.fullNameAr || emp.fullName}`,
      message: `${totalDays} day(s) requested from ${d.startDate} to ${d.endDate}.`,
      messageAr: `طلب ${totalDays} يوم من ${d.startDate} إلى ${d.endDate}.`,
      category: 'LEAVE',
      referenceType: 'leave_request',
      referenceId: created?.id,
    });

    res.status(201).json({ request: created });
  } catch (err) {
    console.error('Leave request create error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to submit leave request' });
  }
});

hrWorkflowsRouter.patch('/leaves/requests/:id/review', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const reqId = Number(req.params['id']);
    const b = req.body as { status?: string; reviewNotes?: string };
    const nextStatus = b.status;

    if (!nextStatus || !['APPROVED', 'REJECTED', 'CANCELLED'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid review status' });
      return;
    }

    const [existing] = await db
      .select()
      .from(leaveRequests)
      .where(and(eq(leaveRequests.id, reqId), eq(leaveRequests.companyId, companyId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Leave request not found' });
      return;
    }

    // Employees can only cancel their own PENDING request
    if (authCtx.role === 'EMPLOYEE') {
      if (existing.employeeId !== authCtx.employeeId || nextStatus !== 'CANCELLED' || existing.status !== 'PENDING') {
        res.status(403).json({ error: 'Forbidden: Only HR or Supervisors can approve or reject leave requests' });
        return;
      }
    } else if (authCtx.role === 'SUPERVISOR') {
      const [targetEmp] = await db
        .select({ departmentId: employees.departmentId })
        .from(employees)
        .where(and(eq(employees.id, existing.employeeId), eq(employees.companyId, companyId)))
        .limit(1);
      if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
        res.status(403).json({ error: 'Forbidden: Leave request belongs to another department' });
        return;
      }
      if (existing.employeeId === authCtx.employeeId && nextStatus !== 'CANCELLED') {
        res.status(403).json({ error: 'Forbidden: Supervisors cannot approve or reject their own leave request' });
        return;
      }
    }

    const prevStatus = existing.status;

    // Update balance and request atomically ONLY on transition to/from APPROVED
    const year = Number(existing.startDate.slice(0, 4));
    const daysNum = Number(existing.totalDays);

    const updated = await runInDbTransaction(async () => {
      if (prevStatus !== 'APPROVED' && nextStatus === 'APPROVED') {
        const [bal] = await db
          .select()
          .from(leaveBalances)
          .where(
            and(
              eq(leaveBalances.employeeId, existing.employeeId),
              eq(leaveBalances.leaveTypeId, existing.leaveTypeId),
              eq(leaveBalances.year, year),
            ),
          )
          .limit(1);

        if (bal) {
          const newUsed = Number(bal.usedDays) + daysNum;
          await db
            .update(leaveBalances)
            .set({ usedDays: newUsed.toFixed(2), updatedAt: new Date() })
            .where(eq(leaveBalances.id, bal.id));
        }
      } else if (prevStatus === 'APPROVED' && nextStatus === 'CANCELLED') {
        const [bal] = await db
          .select()
          .from(leaveBalances)
          .where(
            and(
              eq(leaveBalances.employeeId, existing.employeeId),
              eq(leaveBalances.leaveTypeId, existing.leaveTypeId),
              eq(leaveBalances.year, year),
            ),
          )
          .limit(1);

        if (bal) {
          const newUsed = Math.max(0, Number(bal.usedDays) - daysNum);
          await db
            .update(leaveBalances)
            .set({ usedDays: newUsed.toFixed(2), updatedAt: new Date() })
            .where(eq(leaveBalances.id, bal.id));
        }
      }

      const [saved] = await db
        .update(leaveRequests)
        .set({
          status: nextStatus,
          reviewedByUserId: authCtx.userId,
          reviewedAt: new Date(),
          reviewNotes: b.reviewNotes || null,
        })
        .where(eq(leaveRequests.id, reqId))
        .returning();
      return saved;
    });

    const [linkedUser] = await db
      .select()
      .from(users)
      .where(and(eq(users.employeeId, existing.employeeId), eq(users.companyId, companyId)))
      .limit(1);
    if (linkedUser && nextStatus !== 'CANCELLED') {
      await createNotification({
        companyId,
        targetUserId: linkedUser.id,
        title: `Leave request ${nextStatus.toLowerCase()}`,
        titleAr: nextStatus === 'APPROVED' ? 'تمت الموافقة على طلب الإجازة' : 'تم رفض طلب الإجازة',
        message: `Your leave request (${existing.startDate} to ${existing.endDate}) was ${nextStatus.toLowerCase()}.`,
        messageAr: `طلب الإجازة من ${existing.startDate} إلى ${existing.endDate}: ${nextStatus === 'APPROVED' ? 'مقبول' : 'مرفوض'}.`,
        category: 'LEAVE',
        referenceType: 'leave_request',
        referenceId: reqId,
      });
    }

    await recordAudit({
      companyId,
      actorUserId: authCtx.userId,
      actorName: authCtx.displayName,
      action: `LEAVE_${nextStatus}`,
      entityType: 'leave_request',
      entityId: reqId,
      oldValues: { status: prevStatus },
      newValues: { status: nextStatus },
      reason: b.reviewNotes || null,
      ipAddress: req.ip,
    });

    res.json({ request: updated });
  } catch (err) {
    console.error('Leave review error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to update leave request' });
  }
});

// ==================== PERMISSIONS ====================
hrWorkflowsRouter.get('/permissions', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;

    let empRows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        fullNameAr: employees.fullNameAr,
        departmentId: employees.departmentId,
      })
      .from(employees)
      .where(eq(employees.companyId, companyId));

    if (authCtx.role === 'EMPLOYEE') {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    } else if (authCtx.role === 'SUPERVISOR') {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
    }

    const allowedIds = new Set(empRows.map((e) => e.id));
    const empMap = new Map(empRows.map((e) => [e.id, e]));

    const reqRows = await db
      .select()
      .from(permissionRequests)
      .where(eq(permissionRequests.companyId, companyId))
      .orderBy(desc(permissionRequests.createdAt));

    res.json({
      permissions: reqRows
        .filter((r) => allowedIds.has(r.employeeId))
        .map((r) => ({
          ...r,
          employeeCode: empMap.get(r.employeeId)?.employeeCode ?? '',
          employeeName: empMap.get(r.employeeId)?.fullName ?? '',
          employeeNameAr: empMap.get(r.employeeId)?.fullNameAr ?? '',
        })),
    });
  } catch (err) {
    console.error('Permissions GET error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load permissions' });
  }
});

const permReqSchema = z.object({
  employeeId: z.number().int().positive().optional(),
  permissionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  permissionType: z.enum(['PERSONAL', 'MEDICAL', 'LATE_ARRIVAL', 'EARLY_DEPARTURE', 'WORK_ERRAND']),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  reason: z.string().min(3).max(300),
});

hrWorkflowsRouter.post('/permissions', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const parsed = permReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid permission request data' });
      return;
    }

    const d = parsed.data;
    if (authCtx.role === 'EMPLOYEE' && d.employeeId && d.employeeId !== authCtx.employeeId) {
      res.status(403).json({ error: 'Forbidden: Cannot submit permission requests for another employee' });
      return;
    }

    const targetEmpId =
      authCtx.role === 'EMPLOYEE' ? authCtx.employeeId : (d.employeeId ?? authCtx.employeeId);
    if (!targetEmpId) {
      res.status(400).json({ error: 'Employee is required' });
      return;
    }

    const [emp] = await db
      .select()
      .from(employees)
      .where(and(eq(employees.id, targetEmpId), eq(employees.companyId, companyId)))
      .limit(1);

    if (!emp) {
      res.status(404).json({ error: 'Employee not found in this company' });
      return;
    }

    if (authCtx.role === 'SUPERVISOR' && emp.departmentId !== authCtx.supervisorDepartmentId) {
      res.status(403).json({ error: 'Forbidden: Target employee is outside your assigned department' });
      return;
    }

    const [sh, sm] = d.startTime.split(':').map(Number);
    const [eh, em] = d.endTime.split(':').map(Number);
    const durationMinutes = (eh! * 60 + em!) - (sh! * 60 + sm!);
    if (durationMinutes <= 0) {
      res.status(400).json({ error: 'End time must be after start time' });
      return;
    }

    const [created] = await db
      .insert(permissionRequests)
      .values({
        companyId,
        employeeId: targetEmpId,
        permissionDate: d.permissionDate,
        permissionType: d.permissionType,
        startTime: d.startTime,
        endTime: d.endTime,
        durationMinutes,
        reason: d.reason,
        status: 'PENDING',
      })
      .returning();

    await createNotification({
      companyId,
      targetRole: 'HR_MANAGER',
      title: `New permission request from ${emp.fullName}`,
      titleAr: `طلب إذن جديد من ${emp.fullNameAr || emp.fullName}`,
      message: `${d.permissionType} on ${d.permissionDate} (${d.startTime} - ${d.endTime}).`,
      messageAr: `${d.permissionType} بتاريخ ${d.permissionDate} (${d.startTime} - ${d.endTime}).`,
      category: 'PERMISSION',
      referenceType: 'permission_request',
      referenceId: created?.id,
    });

    res.status(201).json({ permission: created });
  } catch (err) {
    console.error('Create permission error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to submit permission request' });
  }
});

hrWorkflowsRouter.patch(
  '/permissions/:id/review',
  requireRole('SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: 'Forbidden: Supervisor account has no assigned department' });
        return;
      }
      const companyId = authCtx.companyId!;
      const id = Number(req.params['id']);
      const b = req.body as { status?: string; reviewNotes?: string };
      if (!b.status || !['APPROVED', 'REJECTED'].includes(b.status)) {
        res.status(400).json({ error: 'Invalid status' });
        return;
      }

      const [existing] = await db
        .select()
        .from(permissionRequests)
        .where(and(eq(permissionRequests.id, id), eq(permissionRequests.companyId, companyId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Permission request not found' });
        return;
      }

      if (authCtx.role === 'SUPERVISOR') {
        const [targetEmp] = await db
          .select({ departmentId: employees.departmentId })
          .from(employees)
          .where(and(eq(employees.id, existing.employeeId), eq(employees.companyId, companyId)))
          .limit(1);
        if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: 'Forbidden: Permission request belongs to another department' });
          return;
        }
        if (existing.employeeId === authCtx.employeeId) {
          res.status(403).json({ error: 'Forbidden: Supervisors cannot review their own permission request' });
          return;
        }
      }

      const [updated] = await db
        .update(permissionRequests)
        .set({
          status: b.status,
          reviewedByUserId: authCtx.userId,
          reviewedAt: new Date(),
          reviewNotes: b.reviewNotes || null,
        })
        .where(and(eq(permissionRequests.id, id), eq(permissionRequests.companyId, companyId)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Permission request not found' });
        return;
      }

      const [linkedUser] = await db
        .select()
        .from(users)
        .where(and(eq(users.employeeId, updated.employeeId), eq(users.companyId, companyId)))
        .limit(1);
      if (linkedUser) {
        await createNotification({
          companyId,
          targetUserId: linkedUser.id,
          title: `Permission request ${b.status.toLowerCase()}`,
          titleAr: b.status === 'APPROVED' ? 'تمت الموافقة على الإذن' : 'تم رفض طلب الإذن',
          message: `Your permission on ${updated.permissionDate} (${updated.startTime}-${updated.endTime}) was ${b.status.toLowerCase()}.`,
          messageAr: `طلب الإذن بتاريخ ${updated.permissionDate}: ${b.status === 'APPROVED' ? 'مقبول' : 'مرفوض'}.`,
          category: 'PERMISSION',
        });
      }

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: `PERMISSION_${b.status}`,
        entityType: 'permission_request',
        entityId: id,
        newValues: { status: b.status },
        ipAddress: req.ip,
      });

      res.json({ permission: updated });
    } catch (err) {
      console.error('Permission review error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to update permission request' });
    }
  },
);

// ==================== HOLIDAYS ====================
hrWorkflowsRouter.get('/holidays', async (req: AuthRequest, res) => {
  try {
    const companyId = req.auth!.companyId!;
    const rows = await db
      .select()
      .from(holidays)
      .where(eq(holidays.companyId, companyId))
      .orderBy(holidays.holidayDate);
    res.json({ holidays: rows });
  } catch (err) {
    console.error('Holidays GET error:', err);
    res.status(500).json({ error: 'Failed to load holidays' });
  }
});

hrWorkflowsRouter.post(
  '/holidays',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const b = req.body as {
        name?: string;
        nameAr?: string;
        holidayDate?: string;
        holidayType?: string;
        departmentId?: number | null;
        isRecurring?: boolean;
        notes?: string;
      };
      if (!b.name || !b.holidayDate) {
        res.status(400).json({ error: 'Holiday name and date are required' });
        return;
      }
      const [created] = await db
        .insert(holidays)
        .values({
          companyId,
          name: b.name.trim(),
          nameAr: b.nameAr?.trim() || b.name.trim(),
          holidayDate: b.holidayDate,
          holidayType: b.holidayType || 'OFFICIAL',
          departmentId: b.departmentId ?? null,
          isRecurring: Boolean(b.isRecurring),
          notes: b.notes || null,
        })
        .returning();
      res.status(201).json({ holiday: created });
    } catch (err) {
      console.error('Create holiday error:', err);
      res.status(500).json({ error: 'Failed to create holiday' });
    }
  },
);

hrWorkflowsRouter.delete(
  '/holidays/:id',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const id = Number(req.params['id']);
      await db.delete(holidays).where(and(eq(holidays.id, id), eq(holidays.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete holiday error:', err);
      res.status(500).json({ error: 'Failed to delete holiday' });
    }
  },
);

// ==================== MONTHLY REPORTS & CLOSING ====================
hrWorkflowsRouter.get('/reports/monthly', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const now = new Date();
    const year = Number(req.query['year']) || now.getFullYear();
    const month = Number(req.query['month']) || now.getMonth() + 1;
    const requestedDeptId = req.query['departmentId'] ? Number(req.query['departmentId']) : undefined;
    const requestedEmpId = req.query['employeeId'] ? Number(req.query['employeeId']) : undefined;
    const shiftId = req.query['shiftId'] ? Number(req.query['shiftId']) : undefined;

    let departmentId = requestedDeptId;
    let employeeId = requestedEmpId;

    if (authCtx.role === 'EMPLOYEE') {
      if (requestedDeptId) {
        res.status(403).json({ error: 'Forbidden: Department reports are restricted' });
        return;
      }
      if (!requestedEmpId) {
        res.status(403).json({ error: 'Forbidden: Company-wide monthly reports are restricted' });
        return;
      }
      if (requestedEmpId !== authCtx.employeeId) {
        res.status(403).json({ error: 'Forbidden: Cannot view another employee monthly report' });
        return;
      }
      employeeId = authCtx.employeeId;
    } else if (authCtx.role === 'SUPERVISOR') {
      if (requestedDeptId && requestedDeptId !== authCtx.supervisorDepartmentId) {
        res.status(403).json({ error: 'Forbidden: Cannot access monthly report for another department' });
        return;
      }
      if (requestedEmpId) {
        const [targetEmp] = await db
          .select({ departmentId: employees.departmentId })
          .from(employees)
          .where(and(eq(employees.id, requestedEmpId), eq(employees.companyId, companyId)))
          .limit(1);
        if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: 'Forbidden: Employee is outside your assigned department' });
          return;
        }
      }
      departmentId = authCtx.supervisorDepartmentId!;
    }

    const report = await generateMonthlyReport({
      companyId,
      year,
      month,
      departmentId,
      employeeId,
      shiftId,
    });
    res.json(report);
  } catch (err) {
    console.error('Monthly report error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to generate monthly report' });
  }
});

hrWorkflowsRouter.post(
  '/reports/close-month',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const year = Number(req.body?.year);
      const month = Number(req.body?.month);
      if (!year || !month) {
        res.status(400).json({ error: 'Year and month are required' });
        return;
      }

      const existing = await db
        .select()
        .from(monthlyClosings)
        .where(
          and(
            eq(monthlyClosings.companyId, companyId),
            eq(monthlyClosings.year, year),
            eq(monthlyClosings.month, month),
          ),
        );
      const nextVersion = existing.length > 0 ? Math.max(...existing.map((e) => e.version)) + 1 : 1;
      const reportSnapshot = await generateMonthlyReport({ companyId, year, month });

      const [closed] = await db
        .insert(monthlyClosings)
        .values({
          companyId,
          year,
          month,
          status: 'CLOSED',
          closedByUserId: authCtx.userId,
          snapshotSummary: reportSnapshot.summary,
          version: nextVersion,
        })
        .returning();

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'MONTH_CLOSED',
        entityType: 'monthly_closing',
        entityId: `${year}-${month}-v${nextVersion}`,
        newValues: reportSnapshot.summary,
        ipAddress: req.ip,
      });

      res.json({ closing: closed });
    } catch (err) {
      console.error('Close month error:', err);
      res.status(500).json({ error: 'Failed to close month' });
    }
  },
);

hrWorkflowsRouter.post(
  '/reports/reopen-month',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const year = Number(req.body?.year);
      const month = Number(req.body?.month);
      const reason = String(req.body?.reason || '').trim();
      if (!year || !month || reason.length < 3) {
        res.status(400).json({ error: 'Year, month, and a reopen reason are required' });
        return;
      }

      const existing = await db
        .select()
        .from(monthlyClosings)
        .where(
          and(
            eq(monthlyClosings.companyId, companyId),
            eq(monthlyClosings.year, year),
            eq(monthlyClosings.month, month),
          ),
        );
      const latest = existing.sort((a, b) => b.version - a.version)[0];
      if (!latest) {
        res.status(404).json({ error: 'No closed report found for this period' });
        return;
      }

      const [reopened] = await db
        .update(monthlyClosings)
        .set({
          status: 'REOPENED',
          reopenedByUserId: authCtx.userId,
          reopenedAt: new Date(),
          reopenReason: reason,
        })
        .where(eq(monthlyClosings.id, latest.id))
        .returning();

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'MONTH_REOPENED',
        entityType: 'monthly_closing',
        entityId: `${year}-${month}-v${latest.version}`,
        reason,
        ipAddress: req.ip,
      });

      res.json({ closing: reopened });
    } catch (err) {
      console.error('Reopen month error:', err);
      res.status(500).json({ error: 'Failed to reopen month' });
    }
  },
);

// ==================== NOTIFICATIONS ====================
hrWorkflowsRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const companyId = authCtx.companyId!;
    const allRows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.companyId, companyId))
      .orderBy(desc(notifications.createdAt))
      .limit(100);

    const visible = allRows.filter((n) => isNotificationVisibleToUser(n, authCtx));

    res.json({ notifications: visible });
  } catch (err) {
    console.error('Notifications GET error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

hrWorkflowsRouter.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const companyId = authCtx.companyId!;
    const id = Number(req.params['id']);

    const [notif] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.companyId, companyId)))
      .limit(1);

    if (!notif) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }

    if (!isNotificationVisibleToUser(notif, authCtx)) {
      res.status(403).json({ error: 'Forbidden: Notification does not belong to you' });
      return;
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.companyId, companyId)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark notification read error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

hrWorkflowsRouter.post('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const companyId = authCtx.companyId!;
    const unreadRows = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.companyId, companyId), eq(notifications.isRead, false)));

    const visibleIds = unreadRows
      .filter((n) => isNotificationVisibleToUser(n, authCtx))
      .map((n) => n.id);

    if (visibleIds.length > 0) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.companyId, companyId), inArray(notifications.id, visibleIds)));
    }
    res.json({ ok: true, updatedCount: visibleIds.length });
  } catch (err) {
    console.error('Mark all notifications read error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to update notifications' });
  }
});

// ==================== USER MANAGEMENT & AUDIT LOGS ====================
const VALID_ROLES_ENUM = ['SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR', 'EMPLOYEE'] as const;

hrWorkflowsRouter.get(
  '/users',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const rows = await db
        .select({
          id: users.id,
          uid: users.uid,
          companyId: users.companyId,
          email: users.email,
          displayName: users.displayName,
          role: users.role,
          employeeId: users.employeeId,
          supervisorDepartmentId: users.supervisorDepartmentId,
          isActive: users.isActive,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.companyId, companyId));
      res.json({ users: rows });
    } catch (err) {
      console.error('Users GET error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to load users' });
    }
  },
);

hrWorkflowsRouter.post(
  '/users',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const b = req.body as {
        email?: string;
        displayName?: string;
        role?: string;
        password?: string;
        supervisorDepartmentId?: number | null;
      };
      if (!b.email || !b.displayName || !b.role || !b.password) {
        res.status(400).json({ error: 'Email, display name, role, and password are required' });
        return;
      }
      if (!VALID_ROLES_ENUM.includes(b.role as (typeof VALID_ROLES_ENUM)[number])) {
        res.status(400).json({ error: 'Invalid user role' });
        return;
      }
      if (b.password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters' });
        return;
      }

      const normalizedEmail = b.email.trim().toLowerCase();
      const dup = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      if (dup[0]) {
        res.status(409).json({ error: 'A user with this email already exists' });
        return;
      }

      if (b.role === 'SUPERVISOR' && !b.supervisorDepartmentId) {
        res.status(400).json({ error: 'Supervisor accounts require an assigned department' });
        return;
      }
      if (b.supervisorDepartmentId) {
        const [dept] = await db
          .select({ id: departments.id })
          .from(departments)
          .where(and(eq(departments.id, b.supervisorDepartmentId), eq(departments.companyId, companyId)))
          .limit(1);
        if (!dept) {
          res.status(400).json({ error: 'Assigned department does not belong to this company' });
          return;
        }
      }

      const [created] = await db
        .insert(users)
        .values({
          uid: `usr:${companyId}:${Date.now()}`,
          companyId,
          email: normalizedEmail,
          displayName: b.displayName.trim(),
          role: b.role,
          passwordHash: hashSecret(b.password),
          supervisorDepartmentId: b.supervisorDepartmentId ?? null,
          isActive: true,
        })
        .returning({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          role: users.role,
          supervisorDepartmentId: users.supervisorDepartmentId,
          isActive: users.isActive,
        });

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'USER_CREATED',
        entityType: 'user',
        entityId: created?.id ?? 0,
        newValues: { email: created?.email, role: created?.role },
        ipAddress: req.ip,
      });

      res.status(201).json({ user: created });
    } catch (err) {
      console.error('Create user error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to create user' });
    }
  },
);

hrWorkflowsRouter.patch(
  '/users/:id',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const userId = Number(req.params['id']);
      const b = req.body as { role?: string; isActive?: boolean; supervisorDepartmentId?: number | null; password?: string };

      const [existing] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, userId), eq(users.companyId, companyId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      if (b.role && !VALID_ROLES_ENUM.includes(b.role as (typeof VALID_ROLES_ENUM)[number])) {
        res.status(400).json({ error: 'Invalid user role' });
        return;
      }

      const nextRole = b.role ?? existing.role;
      const nextDeptId =
        b.supervisorDepartmentId !== undefined ? b.supervisorDepartmentId : existing.supervisorDepartmentId;

      if (nextRole === 'SUPERVISOR' && !nextDeptId) {
        res.status(400).json({ error: 'Supervisor accounts require an assigned department' });
        return;
      }

      if (typeof nextDeptId === 'number') {
        const [dept] = await db
          .select({ id: departments.id })
          .from(departments)
          .where(and(eq(departments.id, nextDeptId), eq(departments.companyId, companyId)))
          .limit(1);
        if (!dept) {
          res.status(400).json({ error: 'Assigned department does not belong to this company' });
          return;
        }
      }

      const updateData: Record<string, unknown> = {};
      if (b.role) updateData['role'] = b.role;
      if (typeof b.isActive === 'boolean') updateData['isActive'] = b.isActive;
      if (b.supervisorDepartmentId !== undefined) updateData['supervisorDepartmentId'] = b.supervisorDepartmentId;
      let passwordChanged = false;
      let newPasswordHash: string | null = null;
      if (b.password !== undefined) {
        if (b.password.length < 6) {
          res.status(400).json({ error: 'Password must be at least 6 characters' });
          return;
        }
        newPasswordHash = hashSecret(b.password);
        updateData['passwordHash'] = newPasswordHash;
        passwordChanged = true;
      }

      if (Object.keys(updateData).length === 0) {
        res.status(400).json({ error: 'No valid update fields provided' });
        return;
      }

      const updated = await runInDbTransaction(async () => {
        const [saved] = await db
          .update(users)
          .set(updateData)
          .where(and(eq(users.id, userId), eq(users.companyId, companyId)))
          .returning({
            id: users.id,
            email: users.email,
            displayName: users.displayName,
            role: users.role,
            supervisorDepartmentId: users.supervisorDepartmentId,
            isActive: users.isActive,
            employeeId: users.employeeId,
          });

        if (saved && newPasswordHash && saved.employeeId && saved.role === 'EMPLOYEE') {
          await db
            .update(employees)
            .set({ pinHash: newPasswordHash, updatedAt: new Date() })
            .where(and(eq(employees.id, saved.employeeId), eq(employees.companyId, companyId)));
        }

        return saved;
      });

      const securitySensitiveChange =
        b.role !== undefined ||
        b.isActive !== undefined ||
        b.supervisorDepartmentId !== undefined ||
        passwordChanged;

      if (securitySensitiveChange) {
        await revokeUserSessions(userId);
      }

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: b.role && b.role !== existing.role ? 'USER_ROLE_CHANGED' : 'USER_UPDATED',
        entityType: 'user',
        entityId: userId,
        oldValues: {
          role: existing.role,
          isActive: existing.isActive,
          supervisorDepartmentId: existing.supervisorDepartmentId,
        },
        newValues: {
          role: updated?.role,
          isActive: updated?.isActive,
          supervisorDepartmentId: updated?.supervisorDepartmentId,
          passwordUpdated: passwordChanged,
        },
        ipAddress: req.ip,
      });

      res.json({ user: updated });
    } catch (err) {
      console.error('Update user error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to update user' });
    }
  },
);

hrWorkflowsRouter.get(
  '/audit-logs',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const rows = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.companyId, companyId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(200);
      res.json({ logs: rows });
    } catch (err) {
      console.error('Audit logs error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to load audit logs' });
    }
  },
);

// ==================== SETTINGS, LICENSING, BACKUP, MULTI-COMPANY ====================
hrWorkflowsRouter.get(
  '/settings/company',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const [settings] = await db.select().from(companySettings).where(eq(companySettings.companyId, companyId)).limit(1);
      res.json({ company, settings });
    } catch (err) {
      console.error('Company settings GET error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to load company settings' });
    }
  },
);

hrWorkflowsRouter.patch(
  '/settings/company',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const b = req.body as Record<string, unknown>;

      const compUpdate: Record<string, unknown> = {};
      if (typeof b['name'] === 'string') compUpdate['name'] = b['name'];
      if (typeof b['nameAr'] === 'string') compUpdate['nameAr'] = b['nameAr'];
      if (typeof b['address'] === 'string') compUpdate['address'] = b['address'];
      if (typeof b['phone'] === 'string') compUpdate['phone'] = b['phone'];
      if (typeof b['email'] === 'string') compUpdate['email'] = b['email'];
      if (typeof b['timezone'] === 'string') compUpdate['timezone'] = b['timezone'];

      if (Object.keys(compUpdate).length > 0) {
        await db.update(companies).set(compUpdate).where(eq(companies.id, companyId));
      }

      const settUpdate: Record<string, unknown> = { updatedAt: new Date() };
      if (Array.isArray(b['workingDays'])) settUpdate['workingDays'] = b['workingDays'];
      if (b['standardDailyHours'] !== undefined) settUpdate['standardDailyHours'] = Number(b['standardDailyHours']).toFixed(2);
      if (b['defaultGraceMinutes'] !== undefined) settUpdate['defaultGraceMinutes'] = Number(b['defaultGraceMinutes']);
      if (b['defaultBreakMinutes'] !== undefined) settUpdate['defaultBreakMinutes'] = Number(b['defaultBreakMinutes']);
      if (b['overtimeThresholdMinutes'] !== undefined) settUpdate['overtimeThresholdMinutes'] = Number(b['overtimeThresholdMinutes']);
      if (b['overtimeMultiplier'] !== undefined) settUpdate['overtimeMultiplier'] = Number(b['overtimeMultiplier']).toFixed(2);
      if (b['maxMonthlyPermissionHours'] !== undefined) settUpdate['maxMonthlyPermissionHours'] = Number(b['maxMonthlyPermissionHours']);
      if (b['monthlyClosingDay'] !== undefined) settUpdate['monthlyClosingDay'] = Number(b['monthlyClosingDay']);
      if (typeof b['requireReasonForCorrection'] === 'boolean') settUpdate['requireReasonForCorrection'] = b['requireReasonForCorrection'];
      if (typeof b['kioskEnabled'] === 'boolean') settUpdate['kioskEnabled'] = b['kioskEnabled'];

      await db.update(companySettings).set(settUpdate).where(eq(companySettings.companyId, companyId));

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'COMPANY_SETTINGS_UPDATED',
        entityType: 'company_settings',
        entityId: companyId,
        newValues: b,
        ipAddress: req.ip,
      });

      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const [settings] = await db.select().from(companySettings).where(eq(companySettings.companyId, companyId)).limit(1);
      res.json({ company, settings });
    } catch (err) {
      console.error('Update company settings error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to save company settings' });
    }
  },
);

hrWorkflowsRouter.get(
  '/settings/system',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const allConfigs = await db.select().from(systemConfig);
      const configs = allConfigs.filter((c) => !c.key.startsWith('session_'));

      // Strict tenant isolation: only expose the user's authorized company tenant
      const authorizedCompanies = await db
        .select({
          id: companies.id,
          name: companies.name,
          nameAr: companies.nameAr,
          slug: companies.slug,
          subscriptionTier: companies.subscriptionTier,
          licenseStatus: companies.licenseStatus,
          timezone: companies.timezone,
          isDemoData: companies.isDemoData,
        })
        .from(companies)
        .where(eq(companies.id, companyId));

      const companyEmployees = await db
        .select({ id: employees.id, status: employees.status })
        .from(employees)
        .where(eq(employees.companyId, companyId));
      const activeEmployeeCount = companyEmployees.filter((e) => e.status === 'ACTIVE').length;

      const licenseValidation = company
        ? await validateCompanyLicense(company, activeEmployeeCount)
        : null;

      res.json({
        company,
        configs,
        companies: authorizedCompanies,
        databaseEngine: isSqliteMode ? 'sqlite' : 'postgresql',
        licenseServerConfigured: Boolean(process.env['LICENSE_SERVER_URL']),
        licenseValidation,
      });
    } catch (err) {
      console.error('System settings GET error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to load system settings' });
    }
  },
);

const licenseActivateSchema = z.object({
  mode: z.enum(['STANDALONE', 'SIGNED_KEY']).default('SIGNED_KEY'),
  licenseKey: z.string().max(4000).optional(),
});

hrWorkflowsRouter.post(
  '/settings/license/activate',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const parsed = licenseActivateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid license activation request' });
        return;
      }

      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const deviceId = await getOrCreateInstallationDeviceId();

      const companyEmployees = await db
        .select({ id: employees.id, status: employees.status })
        .from(employees)
        .where(eq(employees.companyId, companyId));
      const activeEmployeeCount = companyEmployees.filter((e) => e.status === 'ACTIVE').length;

      if (parsed.data.mode === 'STANDALONE') {
        const localKey = generateStandaloneLicenseKey(companyId, deviceId);
        await db
          .update(companies)
          .set({
            licenseKey: localKey,
            licenseStatus: 'ACTIVE',
            subscriptionTier: 'ENTERPRISE',
            trialEndsAt: null,
          })
          .where(eq(companies.id, companyId));

        await recordAudit({
          companyId,
          actorUserId: authCtx.userId,
          actorName: authCtx.displayName,
          action: 'LICENSE_STANDALONE_ENABLED',
          entityType: 'company',
          entityId: companyId,
          newValues: { mode: 'OFFLINE_STANDALONE', deviceId },
          ipAddress: req.ip,
        });

        const [updated] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
        const licenseValidation = updated
          ? await validateCompanyLicense(updated, activeEmployeeCount)
          : null;
        res.json({ ok: true, licenseValidation });
        return;
      }

      const key = parsed.data.licenseKey?.trim();
      if (!key) {
        res.status(400).json({ error: 'License key is required' });
        return;
      }

      const verification = verifyOfflineSignedLicense(key, deviceId, activeEmployeeCount);
      if (!verification.valid) {
        res.status(400).json({ error: verification.message, licenseValidation: verification });
        return;
      }

      await db
        .update(companies)
        .set({
          licenseKey: key,
          licenseStatus: verification.status,
          subscriptionTier: verification.tier,
          trialEndsAt: verification.expiresAt ? new Date(verification.expiresAt) : null,
        })
        .where(eq(companies.id, companyId));

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'LICENSE_ACTIVATED',
        entityType: 'company',
        entityId: companyId,
        newValues: {
          mode: verification.mode,
          tier: verification.tier,
          expiresAt: verification.expiresAt,
          deviceId,
        },
        ipAddress: req.ip,
      });

      const [updated] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const licenseValidation = updated
        ? await validateCompanyLicense(updated, activeEmployeeCount)
        : null;
      res.json({ ok: true, licenseValidation });
    } catch (err) {
      console.error('License activate error:', err);
      res.status(500).json({ error: 'Failed to activate offline license' });
    }
  },
);

hrWorkflowsRouter.post(
  '/settings/license/verify',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      if (!company) {
        res.status(404).json({ error: 'Company not found' });
        return;
      }
      const companyEmployees = await db
        .select({ id: employees.id, status: employees.status })
        .from(employees)
        .where(eq(employees.companyId, companyId));
      const activeEmployeeCount = companyEmployees.filter((e) => e.status === 'ACTIVE').length;

      const licenseValidation = await validateCompanyLicense(company, activeEmployeeCount);
      if (company.licenseStatus !== licenseValidation.status) {
        await db
          .update(companies)
          .set({ licenseStatus: licenseValidation.status })
          .where(eq(companies.id, companyId));
      }

      res.json({ ok: true, licenseValidation });
    } catch (err) {
      console.error('License verify error:', err);
      res.status(500).json({ error: 'Failed to verify license' });
    }
  },
);

hrWorkflowsRouter.post(
  '/admin/seed-demo',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      await seedVivamusDemoData(companyId, authCtx.userId, company?.timezone ?? 'Africa/Cairo');
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'DEMO_DATA_SEEDED',
        entityType: 'company',
        entityId: companyId,
        ipAddress: req.ip,
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Seed demo error:', err);
      res.status(500).json({ error: 'Failed to load demo data' });
    }
  },
);

hrWorkflowsRouter.post(
  '/admin/purge-demo',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      await purgeDemoData(companyId);
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'DEMO_DATA_PURGED',
        entityType: 'company',
        entityId: companyId,
        reason: 'Cleared demo records prior to production operation',
        ipAddress: req.ip,
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Purge demo error:', err);
      res.status(500).json({ error: 'Failed to purge demo data' });
    }
  },
);

hrWorkflowsRouter.get(
  '/admin/backup',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;

      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const [settings] = await db.select().from(companySettings).where(eq(companySettings.companyId, companyId)).limit(1);
      const depts = await db.select().from(departments).where(eq(departments.companyId, companyId));
      const shiftRows = await db.select().from(shifts).where(eq(shifts.companyId, companyId));
      const empRows = await db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          fullNameAr: employees.fullNameAr,
          phone: employees.phone,
          email: employees.email,
          departmentId: employees.departmentId,
          employmentType: employees.employmentType,
          hireDate: employees.hireDate,
          status: employees.status,
        })
        .from(employees)
        .where(eq(employees.companyId, companyId));
      const attRows = await db.select().from(attendanceRecords).where(eq(attendanceRecords.companyId, companyId));
      const leaveRows = await db.select().from(leaveRequests).where(eq(leaveRequests.companyId, companyId));
      const permRows = await db.select().from(permissionRequests).where(eq(permissionRequests.companyId, companyId));
      const holidayRows = await db.select().from(holidays).where(eq(holidays.companyId, companyId));

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'DATABASE_BACKUP_EXPORTED',
        entityType: 'company',
        entityId: companyId,
        ipAddress: req.ip,
      });

      res.json({
        exportedAt: new Date().toISOString(),
        schemaVersion: '1.0.0',
        company,
        settings,
        departments: depts,
        shifts: shiftRows,
        employees: empRows,
        attendanceRecords: attRows,
        leaveRequests: leaveRows,
        permissionRequests: permRows,
        holidays: holidayRows,
      });
    } catch (err) {
      console.error('Backup export error:', err);
      res.status(500).json({ error: 'Failed to export database backup' });
    }
  },
);

hrWorkflowsRouter.get(
  '/admin/backups',
  requireRole('SUPER_ADMIN'),
  async (_req: AuthRequest, res) => {
    try {
      res.json({
        summary: getBackupStatusSummary(),
        backups: listBackups(),
      });
    } catch (err) {
      console.error('List backups error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to list database backups' });
    }
  },
);

hrWorkflowsRouter.post(
  '/admin/backups/run',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const label = typeof req.body?.label === 'string' ? req.body.label : 'manual';
      const meta = await createDatabaseBackup({ label });
      await recordAudit({
        companyId: authCtx.companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'SYSTEM_BACKUP_CREATED',
        entityType: 'backup',
        entityId: meta.fileName,
        newValues: { engine: meta.engine, sizeBytes: meta.sizeBytes, integrityOk: meta.integrityOk },
        ipAddress: req.ip,
      });
      res.status(201).json({ backup: meta });
    } catch (err) {
      console.error('Run backup error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to create system backup' });
    }
  },
);

hrWorkflowsRouter.post(
  '/admin/backups/verify',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const fileName = String(req.body?.fileName || '').trim();
      if (!fileName) {
        res.status(400).json({ error: 'Backup fileName is required' });
        return;
      }
      const verification = verifyBackupArchive(fileName);
      res.json({ verification });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'INVALID_BACKUP_NAME' || msg === 'UNSUPPORTED_BACKUP_EXTENSION' || msg === 'INVALID_BACKUP_PATH') {
        res.status(400).json({ error: 'Invalid backup archive name' });
        return;
      }
      if (msg === 'BACKUP_NOT_FOUND') {
        res.status(404).json({ error: 'Backup file not found' });
        return;
      }
      console.error('Verify backup error:', msg || 'failed');
      res.status(500).json({ error: 'Failed to verify backup archive' });
    }
  },
);

hrWorkflowsRouter.post(
  '/admin/backups/restore',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const fileName = String(req.body?.fileName || '').trim();
      if (!fileName) {
        res.status(400).json({ error: 'Backup fileName is required' });
        return;
      }
      const result = await restoreFromBackup(fileName);
      await recordAudit({
        companyId: authCtx.companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'SYSTEM_BACKUP_RESTORED',
        entityType: 'backup',
        entityId: fileName,
        newValues: { safetyBackupFile: result.safetyBackupFile },
        ipAddress: req.ip,
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'AUTOMATED_RESTORE_REQUIRES_SQLITE_DB_OR_HOST_PSQL') {
        res.status(400).json({ error: 'In-app restore supports SQLite .db backups; use psql on the host for PostgreSQL .sql dumps.' });
        return;
      }
      if (msg === 'INVALID_BACKUP_NAME' || msg === 'UNSUPPORTED_BACKUP_EXTENSION' || msg === 'INVALID_BACKUP_PATH') {
        res.status(400).json({ error: 'Invalid backup archive name' });
        return;
      }
      if (msg === 'BACKUP_NOT_FOUND') {
        res.status(404).json({ error: 'Backup file not found' });
        return;
      }
      if (msg === 'BACKUP_VERIFICATION_FAILED') {
        res.status(422).json({ error: 'Backup failed integrity or checksum verification; restore aborted.' });
        return;
      }
      console.error('Restore backup error:', msg || 'failed');
      res.status(500).json({ error: 'Failed to restore backup archive' });
    }
  },
);

hrWorkflowsRouter.get(
  '/admin/backups/download/:fileName',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const rawName = String(req.params['fileName'] || '');
      const safePath = resolveSafeBackupPath(rawName);
      res.download(safePath, rawName);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      res.status(msg === 'INVALID_BACKUP_NAME' || msg === 'UNSUPPORTED_BACKUP_EXTENSION' || msg === 'INVALID_BACKUP_PATH' ? 400 : 404).json({
        error: 'Backup archive unavailable',
      });
    }
  },
);

hrWorkflowsRouter.post(
  '/companies/switch',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const targetCompanyId = Number(req.body?.companyId);

      // Multi-company switching without explicit user_companies membership table is blocked (fail-closed)
      if (!targetCompanyId || targetCompanyId !== authCtx.companyId) {
        await recordAudit({
          companyId: authCtx.companyId,
          actorUserId: authCtx.userId,
          actorName: authCtx.displayName,
          action: 'COMPANY_SWITCH_DENIED',
          entityType: 'company',
          entityId: Number.isFinite(targetCompanyId) ? targetCompanyId : 'invalid',
          reason: 'Cross-company tenant switching requires authorized user-company membership mapping',
          ipAddress: req.ip,
        });
        res.status(403).json({
          error: 'Forbidden: Cross-company tenant switching is not authorized for this account',
        });
        return;
      }

      const [comp] = await db.select().from(companies).where(eq(companies.id, authCtx.companyId!)).limit(1);
      if (!comp) {
        res.status(404).json({ error: 'Company not found' });
        return;
      }

      res.json({ company: comp });
    } catch (err) {
      console.error('Switch company error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to switch company' });
    }
  },
);

// ==================== OFFICE GEOFENCING POLICY ====================
const geofencePolicySchema = z.object({
  enabled: z.boolean(),
  enforceStrict: z.boolean().default(false),
  centerLat: z.number().min(-90).max(90).nullable(),
  centerLng: z.number().min(-180).max(180).nullable(),
  radiusMeters: z.number().int().min(20).max(50000).default(200),
  maxAccuracyMeters: z.number().int().min(10).max(10000).default(250),
  allowKioskWithoutGps: z.boolean().default(true),
});

hrWorkflowsRouter.get(
  '/settings/geofence',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const policy = await getGeofencePolicy(req.auth!.companyId!);
      res.json({ policy });
    } catch (err) {
      console.error('Geofence GET error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to load geofence policy' });
    }
  },
);

hrWorkflowsRouter.patch(
  '/settings/geofence',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const parsed = geofencePolicySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid geofence coordinates or radius settings' });
        return;
      }
      if (parsed.data.enabled && (parsed.data.centerLat === null || parsed.data.centerLng === null)) {
        res.status(400).json({ error: 'Latitude and longitude are required when geofencing is enabled' });
        return;
      }

      const saved = await saveGeofencePolicy(companyId, parsed.data);
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'GEOFENCE_POLICY_UPDATED',
        entityType: 'system_config',
        entityId: `geofence_${companyId}`,
        newValues: saved as unknown as Record<string, unknown>,
        ipAddress: req.ip,
      });

      res.json({ policy: saved });
    } catch (err) {
      console.error('Geofence PATCH error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to update geofence policy' });
    }
  },
);

// ==================== ZKTECO BIOMETRIC INTERFACE ====================
const zkDeviceSchema = z.object({
  id: z.string().max(80).optional(),
  name: z.string().min(2).max(100),
  ip: z.string().min(3).max(120),
  port: z.number().int().min(1).max(65535).default(4370),
  hasCommKey: z.boolean().optional(),
  syncMode: z.enum(['MANUAL_IMPORT', 'LAN_AGENT']).default('MANUAL_IMPORT'),
  enabled: z.boolean().default(true),
});

hrWorkflowsRouter.get(
  '/integrations/zkteco/devices',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const devices = await listZKTecoDevices(req.auth!.companyId!);
      res.json({ devices });
    } catch (err) {
      console.error('ZKTeco list error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to load ZKTeco devices' });
    }
  },
);

hrWorkflowsRouter.post(
  '/integrations/zkteco/devices',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const parsed = zkDeviceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid device configuration' });
        return;
      }
      const saved = await upsertZKTecoDevice(companyId, parsed.data);
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'ZKTECO_DEVICE_SAVED',
        entityType: 'zkteco_device',
        entityId: saved.id,
        newValues: { name: saved.name, ip: saved.ip, port: saved.port, syncMode: saved.syncMode },
        ipAddress: req.ip,
      });
      res.status(201).json({ device: saved });
    } catch (err) {
      console.error('ZKTeco save error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to save ZKTeco device' });
    }
  },
);

hrWorkflowsRouter.delete(
  '/integrations/zkteco/devices/:id',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const deviceId = String(req.params['id'] || '');
      const removed = await removeZKTecoDevice(companyId, deviceId);
      if (!removed) {
        res.status(404).json({ error: 'Device not found' });
        return;
      }
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'ZKTECO_DEVICE_REMOVED',
        entityType: 'zkteco_device',
        entityId: deviceId,
        ipAddress: req.ip,
      });
      res.json({ deleted: true });
    } catch (err) {
      console.error('ZKTeco delete error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to remove ZKTeco device' });
    }
  },
);

hrWorkflowsRouter.post(
  '/integrations/zkteco/test',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId : undefined;
      let ip = typeof req.body?.ip === 'string' ? req.body.ip.trim() : '';
      let port = Number(req.body?.port) || 4370;

      if (deviceId) {
        const devices = await listZKTecoDevices(companyId);
        const target = devices.find((d) => d.id === deviceId);
        if (!target) {
          res.status(404).json({ error: 'ZKTeco device not found' });
          return;
        }
        ip = target.ip;
        port = target.port;
      }

      if (!ip) {
        res.status(400).json({ error: 'Device IP address is required' });
        return;
      }

      const testResult = await testZKTecoTcpReachability(ip, port, 2500);
      if (deviceId) {
        await recordDeviceReachabilityResult(companyId, deviceId, testResult);
      }

      res.json({ test: testResult });
    } catch (err) {
      console.error('ZKTeco test error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to test ZKTeco TCP connection' });
    }
  },
);

const zkImportSchema = z.object({
  deviceId: z.string().min(1).max(80),
  logs: z
    .array(
      z.object({
        eventId: z.string().min(1).max(80),
        employeeCode: z.string().min(1).max(40),
        timestampIso: z.string().datetime(),
        action: z.enum(['CHECK_IN', 'CHECK_OUT']).optional(),
        punchState: z.union([z.number(), z.string()]).optional(),
      }),
    )
    .min(1)
    .max(1000),
});

hrWorkflowsRouter.post(
  '/integrations/zkteco/import',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const parsed = zkImportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid ZKTeco attendance log payload' });
        return;
      }

      const summary = await importZKTecoLogs({
        companyId,
        deviceId: parsed.data.deviceId,
        actorUserId: authCtx.userId,
        logs: parsed.data.logs,
      });

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'ZKTECO_LOGS_IMPORTED',
        entityType: 'zkteco_device',
        entityId: parsed.data.deviceId,
        newValues: {
          importedCount: summary.importedCount,
          deduplicatedCount: summary.deduplicatedCount,
          skippedCount: summary.skippedCount,
          failedCount: summary.failedCount,
        },
        ipAddress: req.ip,
      });

      res.json(summary);
    } catch (err) {
      console.error('ZKTeco import error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to import ZKTeco logs' });
    }
  },
);

