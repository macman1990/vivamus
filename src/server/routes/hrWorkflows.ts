import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, isSqliteMode } from '../../db/index.ts';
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
import { requireAuth, requireCompany, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import { hashSecret } from '../security.ts';
import { generateMonthlyReport } from '../reportService.ts';
import { createNotification, recordAudit } from '../audit.ts';
import { ensureDefaultLeaveTypes, purgeDemoData, seedVivamusDemoData } from '../demoSeeder.ts';
import {
  generateStandaloneLicenseKey,
  getOrCreateInstallationDeviceId,
  validateCompanyLicense,
  verifyOfflineSignedLicense,
} from '../licensing.ts';

export const hrWorkflowsRouter = Router();

hrWorkflowsRouter.use(requireAuth, requireCompany);

// ==================== LEAVES ====================
hrWorkflowsRouter.get('/leaves', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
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

    if (authCtx.role === 'EMPLOYEE' && authCtx.employeeId) {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    } else if (authCtx.role === 'SUPERVISOR' && authCtx.supervisorDepartmentId) {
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
    console.error('Leaves GET error:', err);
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
    const companyId = authCtx.companyId!;
    const parsed = leaveReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid leave request payload' });
      return;
    }

    const d = parsed.data;
    const targetEmpId =
      authCtx.role === 'EMPLOYEE' ? authCtx.employeeId : (d.employeeId ?? authCtx.employeeId);
    if (!targetEmpId) {
      res.status(400).json({ error: 'Employee is required' });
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

    const [emp] = await db.select().from(employees).where(eq(employees.id, targetEmpId)).limit(1);

    await createNotification({
      companyId,
      targetRole: 'HR_MANAGER',
      title: `New leave request from ${emp?.fullName ?? 'Employee'}`,
      titleAr: `طلب إجازة جديد من ${emp?.fullNameAr || emp?.fullName || 'موظف'}`,
      message: `${totalDays} day(s) requested from ${d.startDate} to ${d.endDate}.`,
      messageAr: `طلب ${totalDays} يوم من ${d.startDate} إلى ${d.endDate}.`,
      category: 'LEAVE',
      referenceType: 'leave_request',
      referenceId: created?.id,
    });

    res.status(201).json({ request: created });
  } catch (err) {
    console.error('Leave request create error:', err);
    res.status(500).json({ error: 'Failed to submit leave request' });
  }
});

hrWorkflowsRouter.patch('/leaves/requests/:id/review', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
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
    }

    const prevStatus = existing.status;

    // Update balance ONLY on transition to/from APPROVED
    const year = Number(existing.startDate.slice(0, 4));
    const daysNum = Number(existing.totalDays);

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

    const [updated] = await db
      .update(leaveRequests)
      .set({
        status: nextStatus,
        reviewedByUserId: authCtx.userId,
        reviewedAt: new Date(),
        reviewNotes: b.reviewNotes || null,
      })
      .where(eq(leaveRequests.id, reqId))
      .returning();

    const [linkedUser] = await db.select().from(users).where(eq(users.employeeId, existing.employeeId)).limit(1);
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
    console.error('Leave review error:', err);
    res.status(500).json({ error: 'Failed to update leave request' });
  }
});

// ==================== PERMISSIONS ====================
hrWorkflowsRouter.get('/permissions', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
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

    if (authCtx.role === 'EMPLOYEE' && authCtx.employeeId) {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    } else if (authCtx.role === 'SUPERVISOR' && authCtx.supervisorDepartmentId) {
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
    console.error('Permissions GET error:', err);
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
    const companyId = authCtx.companyId!;
    const parsed = permReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid permission request data' });
      return;
    }

    const d = parsed.data;
    const targetEmpId =
      authCtx.role === 'EMPLOYEE' ? authCtx.employeeId : (d.employeeId ?? authCtx.employeeId);
    if (!targetEmpId) {
      res.status(400).json({ error: 'Employee is required' });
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

    const [emp] = await db.select().from(employees).where(eq(employees.id, targetEmpId)).limit(1);
    await createNotification({
      companyId,
      targetRole: 'HR_MANAGER',
      title: `New permission request from ${emp?.fullName ?? 'Employee'}`,
      titleAr: `طلب إذن جديد من ${emp?.fullNameAr || emp?.fullName || 'موظف'}`,
      message: `${d.permissionType} on ${d.permissionDate} (${d.startTime} - ${d.endTime}).`,
      messageAr: `${d.permissionType} بتاريخ ${d.permissionDate} (${d.startTime} - ${d.endTime}).`,
      category: 'PERMISSION',
      referenceType: 'permission_request',
      referenceId: created?.id,
    });

    res.status(201).json({ permission: created });
  } catch (err) {
    console.error('Create permission error:', err);
    res.status(500).json({ error: 'Failed to submit permission request' });
  }
});

hrWorkflowsRouter.patch(
  '/permissions/:id/review',
  requireRole('SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const id = Number(req.params['id']);
      const b = req.body as { status?: string; reviewNotes?: string };
      if (!b.status || !['APPROVED', 'REJECTED'].includes(b.status)) {
        res.status(400).json({ error: 'Invalid status' });
        return;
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

      const [linkedUser] = await db.select().from(users).where(eq(users.employeeId, updated.employeeId)).limit(1);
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
      console.error('Permission review error:', err);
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
    const companyId = authCtx.companyId!;
    const now = new Date();
    const year = Number(req.query['year']) || now.getFullYear();
    const month = Number(req.query['month']) || now.getMonth() + 1;
    const departmentId =
      authCtx.role === 'SUPERVISOR' && authCtx.supervisorDepartmentId
        ? authCtx.supervisorDepartmentId
        : req.query['departmentId']
          ? Number(req.query['departmentId'])
          : undefined;
    const employeeId =
      authCtx.role === 'EMPLOYEE' && authCtx.employeeId
        ? authCtx.employeeId
        : req.query['employeeId']
          ? Number(req.query['employeeId'])
          : undefined;
    const shiftId = req.query['shiftId'] ? Number(req.query['shiftId']) : undefined;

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
    console.error('Monthly report error:', err);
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

    const visible = allRows.filter(
      (n) =>
        n.targetUserId === authCtx.userId ||
        (!n.targetUserId &&
          (n.targetRole === authCtx.role ||
            (authCtx.role === 'SUPER_ADMIN' && n.targetRole === 'HR_MANAGER'))),
    );

    res.json({ notifications: visible });
  } catch (err) {
    console.error('Notifications GET error:', err);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

hrWorkflowsRouter.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const companyId = req.auth!.companyId!;
    const id = Number(req.params['id']);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.companyId, companyId)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark notification read error:', err);
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

hrWorkflowsRouter.post('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    const companyId = req.auth!.companyId!;
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.companyId, companyId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark all notifications read error:', err);
    res.status(500).json({ error: 'Failed to update notifications' });
  }
});

// ==================== USER MANAGEMENT & AUDIT LOGS ====================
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
      console.error('Users GET error:', err);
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
      const [created] = await db
        .insert(users)
        .values({
          uid: `usr:${companyId}:${Date.now()}`,
          companyId,
          email: b.email.trim().toLowerCase(),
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
      console.error('Create user error:', err);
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

      const updateData: Record<string, unknown> = {};
      if (b.role) updateData['role'] = b.role;
      if (typeof b.isActive === 'boolean') updateData['isActive'] = b.isActive;
      if (b.supervisorDepartmentId !== undefined) updateData['supervisorDepartmentId'] = b.supervisorDepartmentId;
      if (b.password && b.password.length >= 6) updateData['passwordHash'] = hashSecret(b.password);

      const [updated] = await db
        .update(users)
        .set(updateData)
        .where(and(eq(users.id, userId), eq(users.companyId, companyId)))
        .returning({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          role: users.role,
          isActive: users.isActive,
        });

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'USER_UPDATED',
        entityType: 'user',
        entityId: userId,
        newValues: { role: updated?.role, isActive: updated?.isActive },
        ipAddress: req.ip,
      });

      res.json({ user: updated });
    } catch (err) {
      console.error('Update user error:', err);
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
      console.error('Audit logs error:', err);
      res.status(500).json({ error: 'Failed to load audit logs' });
    }
  },
);

// ==================== SETTINGS, LICENSING, BACKUP, MULTI-COMPANY ====================
hrWorkflowsRouter.get('/settings/company', async (req: AuthRequest, res) => {
  try {
    const companyId = req.auth!.companyId!;
    const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
    const [settings] = await db.select().from(companySettings).where(eq(companySettings.companyId, companyId)).limit(1);
    res.json({ company, settings });
  } catch (err) {
    console.error('Company settings GET error:', err);
    res.status(500).json({ error: 'Failed to load company settings' });
  }
});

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
      console.error('Update company settings error:', err);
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
      const configs = await db.select().from(systemConfig);
      const allCompanies = await db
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
        .from(companies);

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
        companies: allCompanies,
        databaseEngine: isSqliteMode ? 'sqlite' : 'postgresql',
        licenseServerConfigured: Boolean(process.env['LICENSE_SERVER_URL']),
        licenseValidation,
      });
    } catch (err) {
      console.error('System settings GET error:', err);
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

hrWorkflowsRouter.post(
  '/companies/switch',
  requireRole('SUPER_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const targetCompanyId = Number(req.body?.companyId);
      const [comp] = await db.select().from(companies).where(eq(companies.id, targetCompanyId)).limit(1);
      if (!comp) {
        res.status(404).json({ error: 'Company not found' });
        return;
      }
      await db.update(users).set({ companyId: targetCompanyId }).where(eq(users.id, authCtx.userId));
      res.json({ company: comp });
    } catch (err) {
      console.error('Switch company error:', err);
      res.status(500).json({ error: 'Failed to switch company' });
    }
  },
);
