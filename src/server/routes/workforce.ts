import { Router } from 'express';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { z } from 'zod';
import { db, runInDbTransaction } from '../../db/index.ts';
import {
  attendanceEvents,
  attendanceRecords,
  companies,
  companySettings,
  departments,
  employees,
  holidays,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  monthlyClosings,
  permissionRequests,
  positions,
  shiftAssignments,
  shifts,
  users,
  weeklySchedules,
} from '../../db/tables.ts';
import {
  isEmployeeIdentityValid,
  isSupervisorScopeValid,
  requireAuth,
  requireCompany,
  requireRole,
  type AuthRequest,
} from '../../middleware/auth.ts';
import { hashSecret } from '../security.ts';
import { revokeUserSessions } from '../sessionStore.ts';
import {
  addDaysToDateStr,
  calculateAttendanceMetrics,
  getZonedDateParts,
  type ShiftRule,
} from '../attendanceEngine.ts';
import { executeAttendancePunch, getActiveShiftForEmployee } from './authAndSetup.ts';
import { createNotification, recordAudit } from '../audit.ts';
import { evaluateGeofence, getGeofencePolicy, type GpsCoordsInput } from '../geofence.ts';

export const workforceRouter = Router();

workforceRouter.use(requireAuth, requireCompany);

// ==================== DASHBOARD ====================
workforceRouter.get(
  '/dashboard',
  requireRole('SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: 'Forbidden: Supervisor account has no assigned department' });
        return;
      }
      const companyId = authCtx.companyId!;
      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const [settings] = await db.select().from(companySettings).where(eq(companySettings.companyId, companyId)).limit(1);
      const timeZone = company?.timezone ?? 'Africa/Cairo';
      const todayStr = getZonedDateParts(new Date(), timeZone).dateStr;

      let empRows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        fullNameAr: employees.fullNameAr,
        departmentId: employees.departmentId,
        positionId: employees.positionId,
        status: employees.status,
        avatarUrl: employees.avatarUrl,
      })
      .from(employees)
      .where(eq(employees.companyId, companyId));

    // Supervisor isolation: fail-closed strictly to assigned department
    if (authCtx.role === 'SUPERVISOR') {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
    }

    const activeEmployees = empRows.filter((e) => e.status === 'ACTIVE' || e.status === 'ON_LEAVE');
    let deptRows = await db.select().from(departments).where(eq(departments.companyId, companyId));
    if (authCtx.role === 'SUPERVISOR') {
      deptRows = deptRows.filter((d) => d.id === authCtx.supervisorDepartmentId);
    }
    const deptMap = new Map(deptRows.map((d) => [d.id, d]));

    const weekStartStr = addDaysToDateStr(todayStr, -6);
    const recentAtt = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.companyId, companyId),
          gte(attendanceRecords.workDate, weekStartStr),
          lte(attendanceRecords.workDate, todayStr),
        ),
      );

    const todayLeaves = await db
      .select()
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.companyId, companyId),
          eq(leaveRequests.status, 'APPROVED'),
          lte(leaveRequests.startDate, todayStr),
          gte(leaveRequests.endDate, todayStr),
        ),
      );

    const todayHolidays = await db
      .select()
      .from(holidays)
      .where(and(eq(holidays.companyId, companyId), eq(holidays.holidayDate, todayStr)));

    const scopedAllEmpIds = new Set(empRows.map((e) => e.id));
    const pendingLeaves = (
      await db
        .select()
        .from(leaveRequests)
        .where(and(eq(leaveRequests.companyId, companyId), eq(leaveRequests.status, 'PENDING')))
    ).filter((l) => scopedAllEmpIds.has(l.employeeId));

    const pendingPermissions = (
      await db
        .select()
        .from(permissionRequests)
        .where(and(eq(permissionRequests.companyId, companyId), eq(permissionRequests.status, 'PENDING')))
    ).filter((p) => scopedAllEmpIds.has(p.employeeId));

    const empIdSet = new Set(activeEmployees.map((e) => e.id));
    const todayRecs = recentAtt.filter((r) => r.workDate === todayStr && empIdSet.has(r.employeeId));
    const leaveEmpIds = new Set(todayLeaves.map((l) => l.employeeId).filter((id) => empIdSet.has(id)));

    const presentIds = new Set(todayRecs.map((r) => r.employeeId));
    const lateCount = todayRecs.filter((r) => r.lateMinutes > 0 || r.status === 'LATE').length;
    const currentlyWorking = todayRecs.filter((r) => r.checkInAt && !r.checkOutAt);
    const checkedOutCount = todayRecs.filter((r) => r.checkInAt && r.checkOutAt).length;
    const incompleteRecords = recentAtt.filter((r) => r.workDate < todayStr && r.checkInAt && !r.checkOutAt && empIdSet.has(r.employeeId));

    const isHolidayToday = todayHolidays.some((h) => h.holidayType !== 'SPECIAL_WORKDAY');
    const dowToday = new Date(`${todayStr}T12:00:00Z`).getUTCDay();
    const isWorkingDayToday = (settings?.workingDays ?? [0, 1, 2, 3, 4]).includes(dowToday);

    const absentCount =
      !isWorkingDayToday || isHolidayToday
        ? 0
        : activeEmployees.filter((e) => !presentIds.has(e.id) && !leaveEmpIds.has(e.id)).length;

    // 7-day trend
    const weeklyTrend: Array<{ date: string; present: number; late: number; absent: number }> = [];
    for (let i = -6; i <= 0; i++) {
      const d = addDaysToDateStr(todayStr, i);
      const dayRecs = recentAtt.filter((r) => r.workDate === d && empIdSet.has(r.employeeId));
      const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
      const isWorkDay = (settings?.workingDays ?? [0, 1, 2, 3, 4]).includes(dow);
      const pCount = dayRecs.length;
      const lCount = dayRecs.filter((r) => r.lateMinutes > 0 || r.status === 'LATE').length;
      const aCount = isWorkDay ? Math.max(0, activeEmployees.length - pCount) : 0;
      weeklyTrend.push({ date: d, present: pCount, late: lCount, absent: aCount });
    }

    // Department comparison
    const departmentStats = deptRows.map((dept) => {
      const deptEmps = activeEmployees.filter((e) => e.departmentId === dept.id);
      const deptPresent = todayRecs.filter((r) => deptEmps.some((e) => e.id === r.employeeId)).length;
      return {
        departmentId: dept.id,
        name: dept.name,
        nameAr: dept.nameAr || dept.name,
        total: deptEmps.length,
        present: deptPresent,
        rate: deptEmps.length > 0 ? Math.round((deptPresent / deptEmps.length) * 100) : 0,
      };
    });

    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const recentActivity = todayRecs
      .slice()
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 12)
      .map((r) => {
        const emp = empMap.get(r.employeeId);
        const dept = emp?.departmentId ? deptMap.get(emp.departmentId) : null;
        return {
          ...r,
          employeeCode: emp?.employeeCode ?? '',
          employeeName: emp?.fullName ?? '',
          employeeNameAr: emp?.fullNameAr ?? emp?.fullName ?? '',
          departmentName: dept?.name ?? '',
          departmentNameAr: dept?.nameAr ?? dept?.name ?? '',
        };
      });

    res.json({
      companyName: company?.name ?? 'Vivamus',
      companyNameAr: company?.nameAr ?? company?.name ?? 'فيفاموس',
      timezone: timeZone,
      today: todayStr,
      stats: {
        totalEmployees: activeEmployees.length,
        presentToday: presentIds.size,
        absentToday: absentCount,
        lateToday: lateCount,
        onLeaveToday: leaveEmpIds.size,
        currentlyWorking: currentlyWorking.length,
        checkedOutToday: checkedOutCount,
        incompleteCount: incompleteRecords.length,
      },
      weeklyTrend,
      departmentStats,
      recentActivity,
      notCheckedOut: currentlyWorking.map((r) => {
        const emp = empMap.get(r.employeeId);
        return {
          id: r.id,
          employeeId: r.employeeId,
          employeeCode: emp?.employeeCode ?? '',
          employeeName: emp?.fullName ?? '',
          employeeNameAr: emp?.fullNameAr ?? emp?.fullName ?? '',
          checkInAt: r.checkInAt,
          status: r.status,
        };
      }),
      pendingApprovals: {
        leaves: pendingLeaves.length,
        permissions: pendingPermissions.length,
      },
    });
  } catch (err) {
    console.error('Dashboard error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load dashboard metrics' });
  }
});

// ==================== ATTENDANCE ====================
workforceRouter.get('/attendance/live', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
    const timeZone = company?.timezone ?? 'Africa/Cairo';
    const workDate = (req.query['date'] as string) || getZonedDateParts(new Date(), timeZone).dateStr;

    let empRows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        fullNameAr: employees.fullNameAr,
        departmentId: employees.departmentId,
        status: employees.status,
        avatarUrl: employees.avatarUrl,
      })
      .from(employees)
      .where(eq(employees.companyId, companyId));

    if (authCtx.role === 'SUPERVISOR') {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
    } else if (authCtx.role === 'EMPLOYEE') {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    }

    const allowedEmpIds = new Set(empRows.map((e) => e.id));
    const deptRows = await db.select().from(departments).where(eq(departments.companyId, companyId));
    const shiftRows = await db.select().from(shifts).where(eq(shifts.companyId, companyId));
    const attRows = (
      await db
        .select()
        .from(attendanceRecords)
        .where(and(eq(attendanceRecords.companyId, companyId), eq(attendanceRecords.workDate, workDate)))
    ).filter((r) => allowedEmpIds.has(r.employeeId));

    const deptMap = new Map(deptRows.map((d) => [d.id, d]));
    const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));
    const attMap = new Map(attRows.map((r) => [r.employeeId, r]));

    const rows = empRows
      .filter((e) => e.status !== 'TERMINATED')
      .map((e) => {
        const rec = attMap.get(e.id) ?? null;
        const dept = e.departmentId ? deptMap.get(e.departmentId) : null;
        const shift = rec?.shiftId ? shiftMap.get(rec.shiftId) : null;
        return {
          employeeId: e.id,
          employeeCode: e.employeeCode,
          fullName: e.fullName,
          fullNameAr: e.fullNameAr,
          departmentId: e.departmentId,
          departmentName: dept?.name ?? 'Unassigned',
          departmentNameAr: dept?.nameAr ?? dept?.name ?? 'غير محدد',
          avatarUrl: e.avatarUrl,
          recordId: rec?.id ?? null,
          workDate,
          shiftName: shift?.name ?? 'Default Shift',
          shiftNameAr: shift?.nameAr ?? shift?.name ?? 'الوردية الافتراضية',
          checkInAt: rec?.checkInAt ?? null,
          checkOutAt: rec?.checkOutAt ?? null,
          status: rec?.status ?? (e.status === 'ON_LEAVE' ? 'ON_LEAVE' : 'ABSENT'),
          workedMinutes: rec?.workedMinutes ?? 0,
          lateMinutes: rec?.lateMinutes ?? 0,
          earlyLeaveMinutes: rec?.earlyLeaveMinutes ?? 0,
          overtimeMinutes: rec?.overtimeMinutes ?? 0,
          isManualOverride: rec?.isManualOverride ?? false,
          syncSource: rec?.syncSource ?? null,
        };
      });

    res.json({ workDate, timezone: timeZone, rows });
  } catch (err) {
    console.error('Live attendance error:', err);
    res.status(500).json({ error: 'Failed to load live attendance' });
  }
});

workforceRouter.get('/attendance/history', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
    const timeZone = company?.timezone ?? 'Africa/Cairo';
    const localToday = getZonedDateParts(new Date(), timeZone).dateStr;
    const startDate = (req.query['startDate'] as string) || addDaysToDateStr(localToday, -30);
    const endDate = (req.query['endDate'] as string) || addDaysToDateStr(localToday, 1);
    const filterEmpId = req.query['employeeId'] ? Number(req.query['employeeId']) : null;

    if (authCtx.role === 'EMPLOYEE' && filterEmpId && filterEmpId !== authCtx.employeeId) {
      res.status(403).json({ error: 'Forbidden: Cannot access another employee attendance history' });
      return;
    }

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
      if (filterEmpId) {
        const target = empRows.find((e) => e.id === filterEmpId);
        if (!target || target.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: 'Forbidden: Employee is outside your assigned department' });
          return;
        }
      }
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
    }
    if (filterEmpId) {
      empRows = empRows.filter((e) => e.id === filterEmpId);
    }

    const allowedIds = new Set(empRows.map((e) => e.id));
    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const deptRows = await db.select().from(departments).where(eq(departments.companyId, companyId));
    const deptMap = new Map(deptRows.map((d) => [d.id, d]));

    const records = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.companyId, companyId),
          gte(attendanceRecords.workDate, startDate),
          lte(attendanceRecords.workDate, endDate),
        ),
      )
      .orderBy(desc(attendanceRecords.workDate));

    const filtered = records
      .filter((r) => allowedIds.has(r.employeeId))
      .map((r) => {
        const emp = empMap.get(r.employeeId);
        const dept = emp?.departmentId ? deptMap.get(emp.departmentId) : null;
        return {
          ...r,
          employeeCode: emp?.employeeCode ?? '',
          employeeName: emp?.fullName ?? '',
          employeeNameAr: emp?.fullNameAr ?? emp?.fullName ?? '',
          departmentName: dept?.name ?? '',
          departmentNameAr: dept?.nameAr ?? dept?.name ?? '',
        };
      });

    const page = Math.max(1, Number(req.query['page']) || 1);
    const limit = Math.min(500, Math.max(1, Number(req.query['limit']) || 500));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;

    res.json({
      records: filtered.slice(offset, offset + limit),
      pagination: { page: safePage, limit, total, totalPages },
    });
  } catch (err) {
    console.error('Attendance history error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load attendance history' });
  }
});

workforceRouter.get(
  '/attendance/exceptions',
  requireRole('SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: 'Forbidden: Supervisor account has no assigned department' });
        return;
      }
      const companyId = authCtx.companyId!;
      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const timeZone = company?.timezone ?? 'Africa/Cairo';
      const todayStr = getZonedDateParts(new Date(), timeZone).dateStr;
      const sinceStr = addDaysToDateStr(todayStr, -30);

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

      if (authCtx.role === 'SUPERVISOR') {
        empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      }
      const allowedIds = new Set(empRows.map((e) => e.id));
      const empMap = new Map(empRows.map((e) => [e.id, e]));

      const rows = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.companyId, companyId),
            gte(attendanceRecords.workDate, sinceStr),
          ),
        )
        .orderBy(desc(attendanceRecords.workDate));

      const exceptions = rows
        .filter((r) => allowedIds.has(r.employeeId))
        .filter((r) => {
          const isOldIncomplete = r.workDate < todayStr && Boolean(r.checkInAt) && !r.checkOutAt;
          const isFlaggedOffline = Boolean(r.notes && r.notes.includes('[OFFLINE_SYNC_FLAGGED]'));
          const isFlaggedGeofence = Boolean(r.notes && r.notes.includes('[GEOFENCE_'));
          return isOldIncomplete || isFlaggedOffline || isFlaggedGeofence || r.status === 'INCOMPLETE';
        })
        .slice(0, 100)
        .map((r) => {
          const emp = empMap.get(r.employeeId);
          return {
            id: r.id,
            employeeId: r.employeeId,
            employeeCode: emp?.employeeCode ?? '',
            employeeName: emp?.fullName ?? '',
            employeeNameAr: emp?.fullNameAr ?? emp?.fullName ?? '',
            workDate: r.workDate,
            status: r.status,
            syncSource: r.syncSource,
            checkInAt: r.checkInAt,
            checkOutAt: r.checkOutAt,
            notes: r.notes,
            exceptionType:
              r.notes?.includes('[OFFLINE_SYNC_FLAGGED]')
                ? 'OFFLINE_TIMESTAMP_MISMATCH'
                : r.notes?.includes('[GEOFENCE_')
                  ? 'GEOFENCE_WARNING'
                  : 'MISSING_CHECKOUT',
          };
        });

      res.json({ exceptions });
    } catch (err) {
      console.error('Attendance exceptions error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to load attendance exceptions' });
    }
  },
);

workforceRouter.get('/attendance/events/:recordId', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const recordId = Number(req.params['recordId']);

    const [rec] = await db
      .select({ id: attendanceRecords.id, employeeId: attendanceRecords.employeeId })
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.id, recordId), eq(attendanceRecords.companyId, companyId)))
      .limit(1);

    if (!rec) {
      res.status(404).json({ error: 'Attendance record not found' });
      return;
    }

    if (authCtx.role === 'EMPLOYEE' && rec.employeeId !== authCtx.employeeId) {
      res.status(403).json({ error: 'Forbidden: Cannot view events for another employee' });
      return;
    }

    if (authCtx.role === 'SUPERVISOR') {
      const [emp] = await db
        .select({ departmentId: employees.departmentId })
        .from(employees)
        .where(and(eq(employees.id, rec.employeeId), eq(employees.companyId, companyId)))
        .limit(1);
      if (!emp || emp.departmentId !== authCtx.supervisorDepartmentId) {
        res.status(403).json({ error: 'Forbidden: Attendance record is outside your assigned department' });
        return;
      }
    }

    const events = await db
      .select()
      .from(attendanceEvents)
      .where(and(eq(attendanceEvents.companyId, companyId), eq(attendanceEvents.attendanceRecordId, recordId)))
      .orderBy(desc(attendanceEvents.eventTime));
    res.json({ events });
  } catch (err) {
    console.error('Attendance events error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load attendance events' });
  }
});

workforceRouter.get('/attendance/geofence-status', async (req: AuthRequest, res) => {
  try {
    const companyId = req.auth!.companyId!;
    const policy = await getGeofencePolicy(companyId);
    const configured = Boolean(policy.enabled && policy.centerLat !== null && policy.centerLng !== null);
    res.json({
      enabled: configured,
      enforceStrict: configured && policy.enforceStrict,
      radiusMeters: policy.radiusMeters,
    });
  } catch (err) {
    console.error('Geofence status error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load geofence policy' });
  }
});

workforceRouter.post('/attendance/check-in', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const companyId = authCtx.companyId!;
    const employeeId = authCtx.employeeId;
    if (!employeeId) {
      res.status(403).json({ error: 'Forbidden: Current user is not linked to an employee profile' });
      return;
    }

    const clientTxId = typeof req.body?.clientTxId === 'string' ? req.body.clientTxId : undefined;
    const coords: GpsCoordsInput = {
      latitude: typeof req.body?.latitude === 'number' ? req.body.latitude : null,
      longitude: typeof req.body?.longitude === 'number' ? req.body.longitude : null,
      accuracyMeters: typeof req.body?.accuracyMeters === 'number' ? req.body.accuracyMeters : null,
    };

    const policy = await getGeofencePolicy(companyId);
    const geo = evaluateGeofence(policy, coords);
    if (!geo.allowed) {
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'GEOFENCE_PUNCH_BLOCKED',
        entityType: 'attendance_record',
        entityId: employeeId,
        newValues: { action: 'CHECK_IN', status: geo.status, distanceMeters: geo.distanceMeters },
        ipAddress: req.ip,
      });
      res.status(403).json({ error: geo.errorMessage || 'Outside allowed office geofence' });
      return;
    }

    const deviceInfo =
      geo.checked && geo.distanceMeters !== null
        ? `Self-Service Portal (GPS ${geo.distanceMeters}m)`
        : 'Self-Service Portal';

    const result = await executeAttendancePunch({
      companyId,
      employeeId,
      action: 'CHECK_IN',
      timestamp: new Date(),
      syncSource: 'ONLINE',
      clientTxId,
      actorUserId: authCtx.userId,
      deviceInfo,
      flaggedNote: geo.flagNote,
    });
    res.json({ ...result, geofence: { status: geo.status, distanceMeters: geo.distanceMeters } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'DUPLICATE_CHECK_IN') {
      res.status(409).json({ error: 'Already checked in today' });
      return;
    }
    if (msg === 'EMPLOYEE_INACTIVE') {
      res.status(403).json({ error: 'Employee profile is inactive or suspended' });
      return;
    }
    if (msg === 'MONTH_CLOSED') {
      res.status(403).json({ error: 'Attendance month is closed' });
      return;
    }
    console.error('Check-in error:', msg || 'failed');
    res.status(500).json({ error: 'Check-in failed' });
  }
});

workforceRouter.post('/attendance/check-out', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const companyId = authCtx.companyId!;
    const employeeId = authCtx.employeeId;
    if (!employeeId) {
      res.status(403).json({ error: 'Forbidden: Current user is not linked to an employee profile' });
      return;
    }

    const clientTxId = typeof req.body?.clientTxId === 'string' ? req.body.clientTxId : undefined;
    const coords: GpsCoordsInput = {
      latitude: typeof req.body?.latitude === 'number' ? req.body.latitude : null,
      longitude: typeof req.body?.longitude === 'number' ? req.body.longitude : null,
      accuracyMeters: typeof req.body?.accuracyMeters === 'number' ? req.body.accuracyMeters : null,
    };

    const policy = await getGeofencePolicy(companyId);
    const geo = evaluateGeofence(policy, coords);
    if (!geo.allowed) {
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'GEOFENCE_PUNCH_BLOCKED',
        entityType: 'attendance_record',
        entityId: employeeId,
        newValues: { action: 'CHECK_OUT', status: geo.status, distanceMeters: geo.distanceMeters },
        ipAddress: req.ip,
      });
      res.status(403).json({ error: geo.errorMessage || 'Outside allowed office geofence' });
      return;
    }

    const deviceInfo =
      geo.checked && geo.distanceMeters !== null
        ? `Self-Service Portal (GPS ${geo.distanceMeters}m)`
        : 'Self-Service Portal';

    const result = await executeAttendancePunch({
      companyId,
      employeeId,
      action: 'CHECK_OUT',
      timestamp: new Date(),
      syncSource: 'ONLINE',
      clientTxId,
      actorUserId: authCtx.userId,
      deviceInfo,
      flaggedNote: geo.flagNote,
    });
    res.json({ ...result, geofence: { status: geo.status, distanceMeters: geo.distanceMeters } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NO_CHECK_IN') {
      res.status(400).json({ error: 'Cannot check out before checking in' });
      return;
    }
    if (msg === 'DUPLICATE_CHECK_OUT') {
      res.status(409).json({ error: 'Already checked out today' });
      return;
    }
    if (msg === 'INVALID_CHECKOUT_TIME') {
      res.status(400).json({ error: 'Check-out time cannot be earlier than check-in time' });
      return;
    }
    if (msg === 'EMPLOYEE_INACTIVE') {
      res.status(403).json({ error: 'Employee profile is inactive or suspended' });
      return;
    }
    if (msg === 'MONTH_CLOSED') {
      res.status(403).json({ error: 'Attendance month is closed' });
      return;
    }
    console.error('Check-out error:', msg || 'failed');
    res.status(500).json({ error: 'Check-out failed' });
  }
});

const syncQueueSchema = z.object({
  transactions: z.array(
    z.object({
      clientTxId: z.string().min(3).max(120),
      employeeId: z.number().int().positive().optional(),
      action: z.enum(['CHECK_IN', 'CHECK_OUT']),
      timestampIso: z.string().datetime(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      accuracyMeters: z.number().min(0).max(50000).optional(),
    }),
  ),
});

workforceRouter.post('/attendance/sync', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const parsed = syncQueueSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sync payload' });
      return;
    }

    // Pre-validate scoping for all transactions so cross-employee/cross-dept requests fail closed with 403
    for (const tx of parsed.data.transactions) {
      if (authCtx.role === 'EMPLOYEE' && tx.employeeId && tx.employeeId !== authCtx.employeeId) {
        res.status(403).json({ error: 'Forbidden: Cannot sync attendance for another employee' });
        return;
      }
      const targetEmpId = authCtx.role === 'EMPLOYEE' ? authCtx.employeeId : (tx.employeeId ?? authCtx.employeeId);
      if (targetEmpId) {
        const [emp] = await db
          .select({ id: employees.id, departmentId: employees.departmentId })
          .from(employees)
          .where(and(eq(employees.id, targetEmpId), eq(employees.companyId, companyId)))
          .limit(1);
        if (!emp) {
          res.status(403).json({ error: 'Forbidden: Target employee is not part of this company' });
          return;
        }
        if (authCtx.role === 'SUPERVISOR' && emp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: 'Forbidden: Target employee is outside your assigned department' });
          return;
        }
      }
    }

    const results: Array<{ clientTxId: string; status: 'SYNCED' | 'DEDUPLICATED' | 'FAILED'; error?: string }> = [];
    const serverNow = new Date();
    const maxFutureMs = 2 * 60 * 1000;
    const maxPastMs = 365 * 24 * 60 * 60 * 1000;

    for (const tx of parsed.data.transactions) {
      const targetEmployeeId =
        authCtx.role === 'EMPLOYEE' ? authCtx.employeeId : (tx.employeeId ?? authCtx.employeeId);
      if (!targetEmployeeId) {
        results.push({ clientTxId: tx.clientTxId, status: 'FAILED', error: 'Missing employee ID' });
        continue;
      }

      const candidate = new Date(tx.timestampIso);
      if (
        Number.isNaN(candidate.getTime()) ||
        candidate.getTime() - serverNow.getTime() > maxFutureMs ||
        serverNow.getTime() - candidate.getTime() > maxPastMs
      ) {
        results.push({ clientTxId: tx.clientTxId, status: 'FAILED', error: 'Timestamp is outside allowable bounds' });
        continue;
      }

      let flaggedNote: string | undefined;
      if (Math.abs(serverNow.getTime() - candidate.getTime()) > 15 * 60 * 1000) {
        flaggedNote = '[OFFLINE_SYNC_FLAGGED] Timestamp differs from server time; review recommended.';
        await recordAudit({
          companyId,
          actorUserId: authCtx.userId,
          actorName: authCtx.displayName,
          action: 'OFFLINE_PUNCH_FLAGGED',
          entityType: 'attendance_record',
          entityId: targetEmployeeId,
          newValues: {
            employeeId: targetEmployeeId,
            action: tx.action,
            claimedTimestamp: candidate.toISOString(),
            serverTimestamp: serverNow.toISOString(),
          },
          ipAddress: req.ip,
        });
      }

      const geofencePolicy = await getGeofencePolicy(companyId);
      const geo = evaluateGeofence(geofencePolicy, {
        latitude: tx.latitude ?? null,
        longitude: tx.longitude ?? null,
        accuracyMeters: tx.accuracyMeters ?? null,
      });

      if (!geo.allowed) {
        results.push({
          clientTxId: tx.clientTxId,
          status: 'FAILED',
          error: geo.errorMessage || 'Outside office geofence',
        });
        continue;
      }

      const combinedNotes = [flaggedNote, geo.flagNote].filter(Boolean).join(' | ') || undefined;

      try {
        const resPunch = await executeAttendancePunch({
          companyId,
          employeeId: targetEmployeeId,
          action: tx.action,
          timestamp: candidate,
          syncSource: 'OFFLINE_SYNC',
          clientTxId: tx.clientTxId,
          actorUserId: authCtx.userId,
          deviceInfo: 'Offline Sync Queue',
          flaggedNote: combinedNotes,
        });
        results.push({ clientTxId: tx.clientTxId, status: resPunch.deduplicated ? 'DEDUPLICATED' : 'SYNCED' });
      } catch (err) {
        results.push({
          clientTxId: tx.clientTxId,
          status: 'FAILED',
          error: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }

    res.json({ syncedAt: new Date().toISOString(), results });
  } catch (err) {
    console.error('Offline sync error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Offline synchronization failed' });
  }
});

const manualCorrectSchema = z.object({
  checkInAt: z.string().datetime().nullable().optional(),
  checkOutAt: z.string().datetime().nullable().optional(),
  status: z.enum(['PRESENT', 'LATE', 'ABSENT', 'EARLY_LEAVE', 'INCOMPLETE', 'ON_LEAVE', 'PERMISSION', 'HOLIDAY', 'DAY_OFF', 'OVERTIME']),
  reason: z.string().min(3).max(300),
});

workforceRouter.patch(
  '/attendance/:id/correct',
  requireRole('SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: 'Forbidden: Supervisor account has no assigned department' });
        return;
      }
      const companyId = authCtx.companyId!;
      const recordId = Number(req.params['id']);
      const parsed = manualCorrectSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid correction data. Reason is mandatory.' });
        return;
      }

      const [existing] = await db
        .select()
        .from(attendanceRecords)
        .where(and(eq(attendanceRecords.id, recordId), eq(attendanceRecords.companyId, companyId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Attendance record not found' });
        return;
      }

      if (authCtx.role === 'SUPERVISOR') {
        const [targetEmp] = await db
          .select({ departmentId: employees.departmentId })
          .from(employees)
          .where(and(eq(employees.id, existing.employeeId), eq(employees.companyId, companyId)))
          .limit(1);
        if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: 'Forbidden: Cannot correct attendance outside your assigned department' });
          return;
        }
      }
      const [yStr, mStr] = existing.workDate.split('-');
      const closings = await db
        .select()
        .from(monthlyClosings)
        .where(
          and(
            eq(monthlyClosings.companyId, companyId),
            eq(monthlyClosings.year, Number(yStr)),
            eq(monthlyClosings.month, Number(mStr)),
          ),
        );
      const latestClosing = closings.sort((a, b) => b.version - a.version)[0];
      if (latestClosing?.status === 'CLOSED') {
        res.status(403).json({ error: 'Cannot modify records in a closed month. Reopen the month first.' });
        return;
      }

      const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
      const timeZone = company?.timezone ?? 'Africa/Cairo';
      const shift = await getActiveShiftForEmployee(companyId, existing.employeeId);
      const fallbackShift: ShiftRule = shift ?? {
        id: 0,
        name: 'Standard Shift',
        startTime: '09:00',
        endTime: '17:00',
        isOvernight: false,
        breakMinutes: 60,
        graceMinutes: 15,
        expectedHours: 7,
        overtimeEnabled: true,
        overtimeStartAfterMinutes: 30,
        applicableDays: [0, 1, 2, 3, 4],
      };

      const newCheckIn = parsed.data.checkInAt !== undefined
        ? (parsed.data.checkInAt ? new Date(parsed.data.checkInAt) : null)
        : existing.checkInAt;
      const newCheckOut = parsed.data.checkOutAt !== undefined
        ? (parsed.data.checkOutAt ? new Date(parsed.data.checkOutAt) : null)
        : existing.checkOutAt;

      let workedMinutes = existing.workedMinutes;
      let regularMinutes = existing.regularMinutes;
      let lateMinutes = existing.lateMinutes;
      let earlyLeaveMinutes = existing.earlyLeaveMinutes;
      let overtimeMinutes = existing.overtimeMinutes;
      let breakMinutes = existing.breakMinutes;

      if (newCheckIn) {
        const metrics = calculateAttendanceMetrics({
          workDate: existing.workDate,
          checkInAt: newCheckIn,
          checkOutAt: newCheckOut,
          shift: fallbackShift,
          timeZone,
        });
        workedMinutes = metrics.workedMinutes;
        regularMinutes = metrics.regularMinutes;
        lateMinutes = metrics.lateMinutes;
        earlyLeaveMinutes = metrics.earlyLeaveMinutes;
        overtimeMinutes = metrics.overtimeMinutes;
        breakMinutes = metrics.breakMinutes;
      }

      const oldSnapshot = {
        checkInAt: existing.checkInAt?.toISOString() ?? null,
        checkOutAt: existing.checkOutAt?.toISOString() ?? null,
        status: existing.status,
        workedMinutes: existing.workedMinutes,
      };

      const updated = await runInDbTransaction(async () => {
        const [saved] = await db
          .update(attendanceRecords)
          .set({
            checkInAt: newCheckIn,
            checkOutAt: newCheckOut,
            status: parsed.data.status,
            workedMinutes,
            regularMinutes,
            lateMinutes,
            earlyLeaveMinutes,
            overtimeMinutes,
            breakMinutes,
            isManualOverride: true,
            syncSource: 'MANUAL',
            notes: parsed.data.reason,
            updatedAt: new Date(),
          })
          .where(eq(attendanceRecords.id, existing.id))
          .returning();

        const nextSnapshot = {
          checkInAt: saved?.checkInAt?.toISOString() ?? null,
          checkOutAt: saved?.checkOutAt?.toISOString() ?? null,
          status: saved?.status,
          workedMinutes: saved?.workedMinutes,
        };

        await db.insert(attendanceEvents).values({
          companyId,
          attendanceRecordId: existing.id,
          employeeId: existing.employeeId,
          eventType: 'MANUAL_CORRECTION',
          originalValue: oldSnapshot,
          updatedValue: nextSnapshot,
          reason: parsed.data.reason,
          actorUserId: authCtx.userId,
          deviceInfo: 'Admin Correction',
        });

        return saved;
      });

      const newSnapshot = {
        checkInAt: updated?.checkInAt?.toISOString() ?? null,
        checkOutAt: updated?.checkOutAt?.toISOString() ?? null,
        status: updated?.status,
        workedMinutes: updated?.workedMinutes,
      };

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'ATTENDANCE_MANUAL_CORRECTION',
        entityType: 'attendance_record',
        entityId: existing.id,
        oldValues: oldSnapshot,
        newValues: newSnapshot,
        reason: parsed.data.reason,
        ipAddress: req.ip,
      });

      const [linkedUser] = await db
        .select()
        .from(users)
        .where(eq(users.employeeId, existing.employeeId))
        .limit(1);

      if (linkedUser) {
        await createNotification({
          companyId,
          targetUserId: linkedUser.id,
          title: `Attendance record updated (${existing.workDate})`,
          titleAr: `تعديل سجل الحضور (${existing.workDate})`,
          message: `${authCtx.displayName} updated your record to ${parsed.data.status}. Reason: ${parsed.data.reason}`,
          messageAr: `قام ${authCtx.displayName} بتحديث سجلك إلى ${parsed.data.status}. السبب: ${parsed.data.reason}`,
          category: 'ATTENDANCE',
          referenceType: 'attendance',
          referenceId: existing.id,
        });
      }

      res.json({ record: updated });
    } catch (err) {
      console.error('Manual correction error:', err);
      res.status(500).json({ error: 'Failed to update attendance record' });
    }
  },
);

const overtimeReviewSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  approvedMinutes: z.number().int().min(0).max(960).optional(),
  reason: z.string().min(3).max(300),
});

workforceRouter.patch(
  '/attendance/:id/overtime-review',
  requireRole('SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: 'Forbidden: Supervisor account has no assigned department' });
        return;
      }
      const companyId = authCtx.companyId!;
      const recordId = Number(req.params['id']);
      const parsed = overtimeReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Decision and review reason (min 3 chars) are required' });
        return;
      }

      const [existing] = await db
        .select()
        .from(attendanceRecords)
        .where(and(eq(attendanceRecords.id, recordId), eq(attendanceRecords.companyId, companyId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Attendance record not found' });
        return;
      }

      if (authCtx.role === 'SUPERVISOR') {
        const [targetEmp] = await db
          .select({ departmentId: employees.departmentId })
          .from(employees)
          .where(and(eq(employees.id, existing.employeeId), eq(employees.companyId, companyId)))
          .limit(1);
        if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: 'Forbidden: Record belongs to another department' });
          return;
        }
      }

      const [yStr, mStr] = existing.workDate.split('-');
      const closings = await db
        .select()
        .from(monthlyClosings)
        .where(
          and(
            eq(monthlyClosings.companyId, companyId),
            eq(monthlyClosings.year, Number(yStr)),
            eq(monthlyClosings.month, Number(mStr)),
          ),
        );
      const latestClosing = closings.sort((a, b) => b.version - a.version)[0];
      if (latestClosing?.status === 'CLOSED') {
        res.status(403).json({ error: 'Cannot modify overtime in a closed month' });
        return;
      }

      const nextOvertime =
        parsed.data.decision === 'REJECT'
          ? 0
          : parsed.data.approvedMinutes !== undefined
            ? parsed.data.approvedMinutes
            : existing.overtimeMinutes;

      const updated = await runInDbTransaction(async () => {
        const [saved] = await db
          .update(attendanceRecords)
          .set({
            overtimeMinutes: nextOvertime,
            notes: existing.notes
              ? `${existing.notes} | [OVERTIME_${parsed.data.decision}ED: ${nextOvertime}m]`
              : `[OVERTIME_${parsed.data.decision}ED: ${nextOvertime}m]`,
            updatedAt: new Date(),
          })
          .where(eq(attendanceRecords.id, existing.id))
          .returning();

        await db.insert(attendanceEvents).values({
          companyId,
          attendanceRecordId: existing.id,
          employeeId: existing.employeeId,
          eventType: parsed.data.decision === 'APPROVE' ? 'OVERTIME_APPROVED' : 'OVERTIME_REJECTED',
          originalValue: { overtimeMinutes: existing.overtimeMinutes },
          updatedValue: { overtimeMinutes: nextOvertime },
          reason: parsed.data.reason,
          actorUserId: authCtx.userId,
          deviceInfo: 'Overtime Review',
        });

        return saved;
      });

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: parsed.data.decision === 'APPROVE' ? 'OVERTIME_APPROVED' : 'OVERTIME_REJECTED',
        entityType: 'attendance_record',
        entityId: existing.id,
        oldValues: { overtimeMinutes: existing.overtimeMinutes },
        newValues: { overtimeMinutes: nextOvertime },
        reason: parsed.data.reason,
        ipAddress: req.ip,
      });

      res.json({ record: updated });
    } catch (err) {
      console.error('Overtime review error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to review overtime' });
    }
  },
);

// ==================== EMPLOYEES ====================
workforceRouter.get(
  '/employees',
  requireRole('SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: 'Forbidden: Supervisor account has no assigned department' });
        return;
      }
      const companyId = authCtx.companyId!;

      let rows = await db
        .select({
          id: employees.id,
          companyId: employees.companyId,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          fullNameAr: employees.fullNameAr,
          phone: employees.phone,
          email: employees.email,
          departmentId: employees.departmentId,
          positionId: employees.positionId,
          employmentType: employees.employmentType,
          hireDate: employees.hireDate,
          status: employees.status,
          weeklyWorkingDays: employees.weeklyWorkingDays,
          avatarUrl: employees.avatarUrl,
          notes: employees.notes,
          isDemo: employees.isDemo,
          archivedAt: employees.archivedAt,
          createdAt: employees.createdAt,
        })
        .from(employees)
        .where(eq(employees.companyId, companyId))
        .orderBy(employees.employeeCode);

      if (authCtx.role === 'SUPERVISOR') {
        rows = rows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      }

    const deptRows = await db.select().from(departments).where(eq(departments.companyId, companyId));
    const posRows = await db.select().from(positions).where(eq(positions.companyId, companyId));
    const shiftRows = await db.select().from(shifts).where(eq(shifts.companyId, companyId));
    const assignRows = await db.select().from(shiftAssignments).where(eq(shiftAssignments.companyId, companyId));

    const deptMap = new Map(deptRows.map((d) => [d.id, d]));
    const posMap = new Map(posRows.map((p) => [p.id, p]));
    const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));

      const enriched = rows.map((e) => {
        const dept = e.departmentId ? deptMap.get(e.departmentId) : null;
        const pos = e.positionId ? posMap.get(e.positionId) : null;
        const empAssign = assignRows
          .filter((a) => a.employeeId === e.id)
          .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
        const shift = empAssign ? shiftMap.get(empAssign.shiftId) : null;
        return {
          ...e,
          departmentName: dept?.name ?? 'Unassigned',
          departmentNameAr: dept?.nameAr ?? dept?.name ?? 'غير محدد',
          positionTitle: pos?.title ?? 'Unassigned',
          positionTitleAr: pos?.titleAr ?? pos?.title ?? 'غير محدد',
          shiftId: shift?.id ?? null,
          shiftName: shift?.name ?? 'Unassigned',
          shiftNameAr: shift?.nameAr ?? shift?.name ?? 'غير محدد',
        };
      });

      const q = String(req.query['search'] || '').trim().toLowerCase();
      const statusParam = String(req.query['status'] || '').trim();
      const deptParam = String(req.query['departmentId'] || '').trim();

      const filteredEmps = enriched.filter((e) => {
        const matchQ =
          !q ||
          e.fullName.toLowerCase().includes(q) ||
          (e.fullNameAr || '').toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q) ||
          (e.email || '').toLowerCase().includes(q);
        const matchStatus = !statusParam || statusParam === 'ALL' || e.status === statusParam;
        const matchDept = !deptParam || deptParam === 'ALL' || String(e.departmentId) === deptParam;
        return matchQ && matchStatus && matchDept;
      });

      const page = Math.max(1, Number(req.query['page']) || 1);
      const limit = Math.min(500, Math.max(1, Number(req.query['limit']) || 500));
      const total = filteredEmps.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * limit;

      res.json({
        employees: filteredEmps.slice(offset, offset + limit),
        pagination: { page: safePage, limit, total, totalPages },
      });
    } catch (err) {
      console.error('List employees error:', err);
      res.status(500).json({ error: 'Failed to load employees' });
    }
  },
);

const createEmployeeSchema = z.object({
  employeeCode: z.string().min(2).max(40).optional(),
  fullName: z.string().min(2).max(120),
  fullNameAr: z.string().max(120).optional(),
  phone: z.string().max(40).optional(),
  email: z.string().email().optional().or(z.literal('')),
  departmentId: z.number().int().positive().nullable().optional(),
  positionId: z.number().int().positive().nullable().optional(),
  shiftId: z.number().int().positive().nullable().optional(),
  employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']).default('FULL_TIME'),
  hireDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'SUSPENDED', 'TERMINATED']).default('ACTIVE'),
  pin: z.string().min(4).max(20).default('1234'),
  weeklyWorkingDays: z.array(z.number().int().min(0).max(6)).nullable().optional(),
  notes: z.string().max(500).optional(),
});

workforceRouter.post(
  '/employees',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const parsed = createEmployeeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid employee data', details: parsed.error.flatten() });
        return;
      }

      const d = parsed.data;
      const existingAll = await db.select({ id: employees.id }).from(employees).where(eq(employees.companyId, companyId));
      const code = (d.employeeCode?.trim() || `VIV-${1001 + existingAll.length}`).toUpperCase();

      const dup = await db
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.companyId, companyId), eq(employees.employeeCode, code)))
        .limit(1);

      if (dup[0]) {
        res.status(409).json({ error: `Employee ID ${code} already exists` });
        return;
      }

      if (d.departmentId) {
        const [dept] = await db
          .select({ id: departments.id })
          .from(departments)
          .where(and(eq(departments.id, d.departmentId), eq(departments.companyId, companyId)))
          .limit(1);
        if (!dept) {
          res.status(400).json({ error: 'Invalid department for this company' });
          return;
        }
      }
      if (d.positionId) {
        const [pos] = await db
          .select({ id: positions.id })
          .from(positions)
          .where(and(eq(positions.id, d.positionId), eq(positions.companyId, companyId)))
          .limit(1);
        if (!pos) {
          res.status(400).json({ error: 'Invalid position for this company' });
          return;
        }
      }
      if (d.shiftId) {
        const [sh] = await db
          .select({ id: shifts.id })
          .from(shifts)
          .where(and(eq(shifts.id, d.shiftId), eq(shifts.companyId, companyId)))
          .limit(1);
        if (!sh) {
          res.status(400).json({ error: 'Invalid shift for this company' });
          return;
        }
      }

      const pinHash = hashSecret(d.pin);
      const created = await runInDbTransaction(async () => {
        const [empRow] = await db
          .insert(employees)
          .values({
            companyId,
            employeeCode: code,
            fullName: d.fullName,
            fullNameAr: d.fullNameAr || d.fullName,
            phone: d.phone || null,
            email: d.email || null,
            departmentId: d.departmentId ?? null,
            positionId: d.positionId ?? null,
            employmentType: d.employmentType,
            hireDate: d.hireDate,
            status: d.status,
            pinHash,
            weeklyWorkingDays: d.weeklyWorkingDays ?? null,
            notes: d.notes || null,
          })
          .returning({
            id: employees.id,
            companyId: employees.companyId,
            employeeCode: employees.employeeCode,
            fullName: employees.fullName,
            fullNameAr: employees.fullNameAr,
            status: employees.status,
            hireDate: employees.hireDate,
          });

        if (empRow) {
          await db.insert(users).values({
            uid: `emp:${companyId}:${code}`,
            companyId,
            email: d.email ? d.email.trim().toLowerCase() : `${code.toLowerCase()}@employee.local`,
            displayName: d.fullName,
            role: 'EMPLOYEE',
            passwordHash: pinHash,
            employeeId: empRow.id,
            isActive: d.status === 'ACTIVE' || d.status === 'ON_LEAVE',
          });

          if (d.shiftId) {
            await db.insert(shiftAssignments).values({
              companyId,
              employeeId: empRow.id,
              shiftId: d.shiftId,
              effectiveFrom: d.hireDate,
              assignedByUserId: authCtx.userId,
            });
          }

          // Initialize leave balances for current year
          const year = new Date().getFullYear();
          const lts = await db.select().from(leaveTypes).where(eq(leaveTypes.companyId, companyId));
          for (const lt of lts) {
            await db.insert(leaveBalances).values({
              companyId,
              employeeId: empRow.id,
              leaveTypeId: lt.id,
              year,
              initialDays: String(lt.defaultAnnualDays),
              accumulatedDays: '0.00',
              usedDays: '0.00',
            });
          }
        }
        return empRow;
      });

      if (created) {
        await recordAudit({
          companyId,
          actorUserId: authCtx.userId,
          actorName: authCtx.displayName,
          action: 'EMPLOYEE_CREATED',
          entityType: 'employee',
          entityId: created.id,
          newValues: { employeeCode: code, fullName: d.fullName },
          ipAddress: req.ip,
        });
      }

      res.status(201).json({ employee: created });
    } catch (err) {
      console.error('Create employee error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to create employee' });
    }
  },
);

workforceRouter.patch(
  '/employees/:id',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const empId = Number(req.params['id']);

      const [existing] = await db
        .select()
        .from(employees)
        .where(and(eq(employees.id, empId), eq(employees.companyId, companyId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }

      const b = req.body as Record<string, unknown>;
      if (typeof b['departmentId'] === 'number') {
        const [dept] = await db
          .select({ id: departments.id })
          .from(departments)
          .where(and(eq(departments.id, b['departmentId']), eq(departments.companyId, companyId)))
          .limit(1);
        if (!dept) {
          res.status(400).json({ error: 'Invalid department for this company' });
          return;
        }
      }
      if (typeof b['positionId'] === 'number') {
        const [pos] = await db
          .select({ id: positions.id })
          .from(positions)
          .where(and(eq(positions.id, b['positionId']), eq(positions.companyId, companyId)))
          .limit(1);
        if (!pos) {
          res.status(400).json({ error: 'Invalid position for this company' });
          return;
        }
      }

      const updatePayload: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof b['fullName'] === 'string') updatePayload['fullName'] = b['fullName'];
      if (typeof b['fullNameAr'] === 'string') updatePayload['fullNameAr'] = b['fullNameAr'];
      if (typeof b['phone'] === 'string') updatePayload['phone'] = b['phone'];
      if (typeof b['email'] === 'string') updatePayload['email'] = b['email'];
      if (b['departmentId'] !== undefined) updatePayload['departmentId'] = b['departmentId'];
      if (b['positionId'] !== undefined) updatePayload['positionId'] = b['positionId'];
      if (typeof b['employmentType'] === 'string') updatePayload['employmentType'] = b['employmentType'];
      if (typeof b['status'] === 'string') updatePayload['status'] = b['status'];
      if (typeof b['notes'] === 'string') updatePayload['notes'] = b['notes'];
      if (Array.isArray(b['weeklyWorkingDays'])) updatePayload['weeklyWorkingDays'] = b['weeklyWorkingDays'];

      let newPinHash: string | null = null;
      if (typeof b['pin'] === 'string' && b['pin'].length >= 4) {
        newPinHash = hashSecret(b['pin']);
        updatePayload['pinHash'] = newPinHash;
      }
      if (typeof b['employeeCode'] === 'string' && authCtx.role === 'SUPER_ADMIN') {
        updatePayload['employeeCode'] = b['employeeCode'].trim().toUpperCase();
      }

      const nextStatus = typeof b['status'] === 'string' ? b['status'] : existing.status;
      const shouldDeactivateLinkedUser =
        nextStatus === 'TERMINATED' || nextStatus === 'SUSPENDED' || nextStatus === 'INACTIVE';

      const { updated, linkedUsers } = await runInDbTransaction(async () => {
        const [saved] = await db
          .update(employees)
          .set(updatePayload)
          .where(and(eq(employees.id, empId), eq(employees.companyId, companyId)))
          .returning({
            id: employees.id,
            employeeCode: employees.employeeCode,
            fullName: employees.fullName,
            fullNameAr: employees.fullNameAr,
            status: employees.status,
            departmentId: employees.departmentId,
            positionId: employees.positionId,
          });

        const matchedUsers = await db
          .select({ id: users.id, role: users.role })
          .from(users)
          .where(and(eq(users.employeeId, empId), eq(users.companyId, companyId)));

        if (newPinHash) {
          await db
            .update(users)
            .set({ passwordHash: newPinHash })
            .where(
              and(
                eq(users.employeeId, empId),
                eq(users.companyId, companyId),
                eq(users.role, 'EMPLOYEE'),
              ),
            );
        }

        if (shouldDeactivateLinkedUser) {
          await db
            .update(users)
            .set({ isActive: false })
            .where(and(eq(users.employeeId, empId), eq(users.companyId, companyId)));
        }

        return { updated: saved, linkedUsers: matchedUsers };
      });

      if (newPinHash || shouldDeactivateLinkedUser) {
        for (const u of linkedUsers) {
          await revokeUserSessions(u.id);
        }
      }

      if (newPinHash) {
        await recordAudit({
          companyId,
          actorUserId: authCtx.userId,
          actorName: authCtx.displayName,
          action: 'EMPLOYEE_PIN_UPDATED',
          entityType: 'employee',
          entityId: empId,
          reason: 'Employee PIN synchronized with user credentials and existing sessions revoked',
          ipAddress: req.ip,
        });
      }

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'EMPLOYEE_UPDATED',
        entityType: 'employee',
        entityId: empId,
        oldValues: { fullName: existing.fullName, status: existing.status },
        newValues: { fullName: updated?.fullName, status: updated?.status },
        ipAddress: req.ip,
      });

      res.json({ employee: updated });
    } catch (err) {
      console.error('Update employee error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to update employee' });
    }
  },
);

workforceRouter.post(
  '/employees/:id/archive',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const empId = Number(req.params['id']);

      const { updated, linkedUsers } = await runInDbTransaction(async () => {
        const [saved] = await db
          .update(employees)
          .set({ status: 'TERMINATED', archivedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(employees.id, empId), eq(employees.companyId, companyId)))
          .returning({ id: employees.id, employeeCode: employees.employeeCode, status: employees.status });

        if (!saved) {
          return { updated: null, linkedUsers: [] as Array<{ id: number }> };
        }

        const matchedUsers = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.employeeId, empId), eq(users.companyId, companyId)));

        await db
          .update(users)
          .set({ isActive: false })
          .where(and(eq(users.employeeId, empId), eq(users.companyId, companyId)));

        return { updated: saved, linkedUsers: matchedUsers };
      });

      if (!updated) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }

      for (const u of linkedUsers) {
        await revokeUserSessions(u.id);
      }

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'EMPLOYEE_ARCHIVED',
        entityType: 'employee',
        entityId: empId,
        reason: 'Archived without deleting attendance history; linked user disabled and sessions revoked',
        ipAddress: req.ip,
      });

      res.json({ employee: updated });
    } catch (err) {
      console.error('Archive employee error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to archive employee' });
    }
  },
);

workforceRouter.post(
  '/employees/:id/reactivate',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const empId = Number(req.params['id']);

      const updated = await runInDbTransaction(async () => {
        const [saved] = await db
          .update(employees)
          .set({ status: 'ACTIVE', archivedAt: null, updatedAt: new Date() })
          .where(and(eq(employees.id, empId), eq(employees.companyId, companyId)))
          .returning({ id: employees.id, employeeCode: employees.employeeCode, status: employees.status });

        if (!saved) return null;

        await db
          .update(users)
          .set({ isActive: true })
          .where(and(eq(users.employeeId, empId), eq(users.companyId, companyId)));

        return saved;
      });

      if (!updated) {
        res.status(404).json({ error: 'Employee not found' });
        return;
      }

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'EMPLOYEE_REACTIVATED',
        entityType: 'employee',
        entityId: empId,
        reason: 'Employee reactivated and linked portal account re-enabled',
        ipAddress: req.ip,
      });

      res.json({ employee: updated });
    } catch (err) {
      console.error('Reactivate employee error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to reactivate employee' });
    }
  },
);

workforceRouter.post(
  '/employees/import',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const rows = Array.isArray(req.body?.employees) ? req.body.employees : [];
      if (rows.length === 0) {
        res.status(400).json({ error: 'No employee rows provided' });
        return;
      }

      let imported = 0;
      let skipped = 0;
      const defaultPinHash = hashSecret('1234');
      const depts = await db.select().from(departments).where(eq(departments.companyId, companyId));
      const lts = await db.select().from(leaveTypes).where(eq(leaveTypes.companyId, companyId));
      const year = new Date().getFullYear();

      for (const raw of rows) {
        const code = String(raw.employeeCode || '').trim().toUpperCase();
        const fullName = String(raw.fullName || '').trim();
        if (!code || !fullName) {
          skipped++;
          continue;
        }
        const dup = await db
          .select({ id: employees.id })
          .from(employees)
          .where(and(eq(employees.companyId, companyId), eq(employees.employeeCode, code)))
          .limit(1);
        if (dup[0]) {
          skipped++;
          continue;
        }

        const deptMatch = depts.find(
          (d) => d.name.toLowerCase() === String(raw.department || '').toLowerCase() || d.code === String(raw.department || '').toUpperCase(),
        );

        const empPinHash = raw.pin ? hashSecret(String(raw.pin)) : defaultPinHash;
        const [created] = await db
          .insert(employees)
          .values({
            companyId,
            employeeCode: code,
            fullName,
            fullNameAr: raw.fullNameAr ? String(raw.fullNameAr) : fullName,
            phone: raw.phone ? String(raw.phone) : null,
            email: raw.email ? String(raw.email) : null,
            departmentId: deptMatch?.id ?? null,
            hireDate: raw.hireDate && /^\d{4}-\d{2}-\d{2}$/.test(String(raw.hireDate)) ? String(raw.hireDate) : new Date().toISOString().slice(0, 10),
            status: 'ACTIVE',
            pinHash: empPinHash,
          })
          .returning();

        if (created) {
          await db.insert(users).values({
            uid: `emp:${companyId}:${code}`,
            companyId,
            email: raw.email ? String(raw.email).trim().toLowerCase() : `${code.toLowerCase()}@employee.local`,
            displayName: fullName,
            role: 'EMPLOYEE',
            passwordHash: empPinHash,
            employeeId: created.id,
            isActive: true,
          });
          for (const lt of lts) {
            await db.insert(leaveBalances).values({
              companyId,
              employeeId: created.id,
              leaveTypeId: lt.id,
              year,
              initialDays: String(lt.defaultAnnualDays),
              accumulatedDays: '0.00',
              usedDays: '0.00',
            });
          }
          imported++;
        }
      }

      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: 'EMPLOYEES_BULK_IMPORTED',
        entityType: 'employee',
        entityId: 'batch',
        newValues: { imported, skipped },
        ipAddress: req.ip,
      });

      res.json({ imported, skipped });
    } catch (err) {
      console.error('Import employees error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Employee import failed' });
    }
  },
);

// ==================== DEPARTMENTS & POSITIONS ====================
workforceRouter.get(
  '/departments',
  requireRole('SUPER_ADMIN', 'HR_MANAGER', 'SUPERVISOR'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: 'Forbidden: Supervisor account has no assigned department' });
        return;
      }
      const companyId = authCtx.companyId!;
      let deptRows = await db.select().from(departments).where(eq(departments.companyId, companyId));
      let posRows = await db.select().from(positions).where(eq(positions.companyId, companyId));
      let empRows = await db
        .select({ id: employees.id, departmentId: employees.departmentId, status: employees.status })
        .from(employees)
        .where(eq(employees.companyId, companyId));

      if (authCtx.role === 'SUPERVISOR') {
        deptRows = deptRows.filter((d) => d.id === authCtx.supervisorDepartmentId);
        posRows = posRows.filter((p) => p.departmentId === authCtx.supervisorDepartmentId);
        empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      }

      const enriched = deptRows.map((d) => ({
        ...d,
        employeeCount: empRows.filter((e) => e.departmentId === d.id && e.status !== 'TERMINATED').length,
        positions: posRows.filter((p) => p.departmentId === d.id),
      }));

      res.json({ departments: enriched, positions: posRows });
    } catch (err) {
      console.error('Departments error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to load departments' });
    }
  },
);

workforceRouter.post(
  '/departments',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const b = req.body as { name?: string; nameAr?: string; code?: string; description?: string; customWorkingDays?: number[] | null };
      if (!b.name || !b.code) {
        res.status(400).json({ error: 'Department name and code are required' });
        return;
      }
      const [created] = await db
        .insert(departments)
        .values({
          companyId,
          name: b.name.trim(),
          nameAr: b.nameAr?.trim() || b.name.trim(),
          code: b.code.trim().toUpperCase(),
          description: b.description || null,
          customWorkingDays: b.customWorkingDays ?? null,
        })
        .returning();
      res.status(201).json({ department: created });
    } catch (err) {
      console.error('Create department error:', err);
      res.status(500).json({ error: 'Failed to create department' });
    }
  },
);

workforceRouter.delete(
  '/departments/:id',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const deptId = Number(req.params['id']);
      await db.delete(departments).where(and(eq(departments.id, deptId), eq(departments.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete department error:', err);
      res.status(500).json({ error: 'Failed to delete department' });
    }
  },
);

workforceRouter.post(
  '/positions',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const b = req.body as { title?: string; titleAr?: string; departmentId?: number; level?: string };
      if (!b.title) {
        res.status(400).json({ error: 'Position title is required' });
        return;
      }
      if (b.departmentId) {
        const [dept] = await db
          .select({ id: departments.id })
          .from(departments)
          .where(and(eq(departments.id, b.departmentId), eq(departments.companyId, companyId)))
          .limit(1);
        if (!dept) {
          res.status(400).json({ error: 'Invalid department for this company' });
          return;
        }
      }
      const [created] = await db
        .insert(positions)
        .values({
          companyId,
          departmentId: b.departmentId ?? null,
          title: b.title.trim(),
          titleAr: b.titleAr?.trim() || b.title.trim(),
          level: b.level || null,
        })
        .returning();
      res.status(201).json({ position: created });
    } catch (err) {
      console.error('Create position error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to create position' });
    }
  },
);

workforceRouter.delete(
  '/positions/:id',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const posId = Number(req.params['id']);
      await db.delete(positions).where(and(eq(positions.id, posId), eq(positions.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete position error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to delete position' });
    }
  },
);

// ==================== SHIFTS & ASSIGNMENTS ====================
workforceRouter.get('/shifts', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    let shiftRows = await db.select().from(shifts).where(eq(shifts.companyId, companyId));
    let assignRows = await db.select().from(shiftAssignments).where(eq(shiftAssignments.companyId, companyId));
    let empRows = await db
      .select({ id: employees.id, employeeCode: employees.employeeCode, fullName: employees.fullName, fullNameAr: employees.fullNameAr, departmentId: employees.departmentId })
      .from(employees)
      .where(eq(employees.companyId, companyId));

    if (authCtx.role === 'EMPLOYEE') {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
      assignRows = assignRows.filter((a) => a.employeeId === authCtx.employeeId);
      const myShiftIds = new Set(assignRows.map((a) => a.shiftId));
      shiftRows = shiftRows.filter((s) => myShiftIds.has(s.id));
    } else if (authCtx.role === 'SUPERVISOR') {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      const deptEmpIds = new Set(empRows.map((e) => e.id));
      assignRows = assignRows.filter((a) => deptEmpIds.has(a.employeeId));
    }

    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));

    const assignments = assignRows.map((a) => ({
      ...a,
      employeeCode: empMap.get(a.employeeId)?.employeeCode ?? '',
      employeeName: empMap.get(a.employeeId)?.fullName ?? '',
      employeeNameAr: empMap.get(a.employeeId)?.fullNameAr ?? empMap.get(a.employeeId)?.fullName ?? '',
      shiftName: shiftMap.get(a.shiftId)?.name ?? '',
      shiftNameAr: shiftMap.get(a.shiftId)?.nameAr ?? shiftMap.get(a.shiftId)?.name ?? '',
      shiftStartTime: shiftMap.get(a.shiftId)?.startTime ?? '',
      shiftEndTime: shiftMap.get(a.shiftId)?.endTime ?? '',
    }));

    res.json({ shifts: shiftRows, assignments });
  } catch (err) {
    console.error('Shifts error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load shifts' });
  }
});

const shiftSchema = z.object({
  name: z.string().min(2).max(100),
  nameAr: z.string().max(100).optional(),
  shiftType: z.enum(['FIXED', 'ROTATING', 'FLEXIBLE', 'CUSTOM']).default('FIXED'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  breakMinutes: z.number().int().min(0).max(240).default(60),
  graceMinutes: z.number().int().min(0).max(120).default(15),
  expectedHours: z.number().min(1).max(16).default(8),
  overtimeEnabled: z.boolean().default(true),
  overtimeStartAfterMinutes: z.number().int().min(0).max(180).default(30),
  applicableDays: z.array(z.number().int().min(0).max(6)).default([0, 1, 2, 3, 4]),
  color: z.string().default('#2563EB'),
});

workforceRouter.post(
  '/shifts',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const parsed = shiftSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid shift data' });
        return;
      }
      const d = parsed.data;
      const isOvernight = d.endTime <= d.startTime;
      const [created] = await db
        .insert(shifts)
        .values({
          companyId,
          name: d.name,
          nameAr: d.nameAr || d.name,
          shiftType: d.shiftType,
          startTime: d.startTime,
          endTime: d.endTime,
          isOvernight,
          breakMinutes: d.breakMinutes,
          graceMinutes: d.graceMinutes,
          expectedHours: d.expectedHours.toFixed(2),
          overtimeEnabled: d.overtimeEnabled,
          overtimeStartAfterMinutes: d.overtimeStartAfterMinutes,
          applicableDays: d.applicableDays,
          color: d.color,
        })
        .returning();
      res.status(201).json({ shift: created });
    } catch (err) {
      console.error('Create shift error:', err);
      res.status(500).json({ error: 'Failed to create shift' });
    }
  },
);

workforceRouter.delete(
  '/shifts/:id',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const shiftId = Number(req.params['id']);
      await db.delete(shifts).where(and(eq(shifts.id, shiftId), eq(shifts.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete shift error:', err);
      res.status(500).json({ error: 'Failed to delete shift' });
    }
  },
);

workforceRouter.post(
  '/shift-assignments',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const companyId = authCtx.companyId!;
      const b = req.body as { employeeId?: number; shiftId?: number; effectiveFrom?: string; effectiveTo?: string | null; isTemporary?: boolean };
      if (!b.employeeId || !b.shiftId || !b.effectiveFrom) {
        res.status(400).json({ error: 'Employee, shift, and effective date are required' });
        return;
      }

      const [targetEmp] = await db
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.id, b.employeeId), eq(employees.companyId, companyId)))
        .limit(1);
      if (!targetEmp) {
        res.status(404).json({ error: 'Employee not found in this company' });
        return;
      }

      const [targetShift] = await db
        .select({ id: shifts.id })
        .from(shifts)
        .where(and(eq(shifts.id, b.shiftId), eq(shifts.companyId, companyId)))
        .limit(1);
      if (!targetShift) {
        res.status(404).json({ error: 'Shift not found in this company' });
        return;
      }

      const [created] = await db
        .insert(shiftAssignments)
        .values({
          companyId,
          employeeId: b.employeeId,
          shiftId: b.shiftId,
          effectiveFrom: b.effectiveFrom,
          effectiveTo: b.effectiveTo || null,
          isTemporary: Boolean(b.isTemporary),
          assignedByUserId: authCtx.userId,
        })
        .returning();

      const [linkedUser] = await db
        .select()
        .from(users)
        .where(and(eq(users.employeeId, b.employeeId), eq(users.companyId, companyId)))
        .limit(1);
      if (linkedUser) {
        await createNotification({
          companyId,
          targetUserId: linkedUser.id,
          title: 'Shift schedule updated',
          titleAr: 'تم تحديث جدول الوردية',
          message: `Your shift assignment has been updated effective ${b.effectiveFrom}.`,
          messageAr: `تم تحديث ورديتك اعتباراً من ${b.effectiveFrom}.`,
          category: 'SHIFT',
        });
      }

      res.status(201).json({ assignment: created });
    } catch (err) {
      console.error('Create assignment error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to assign shift' });
    }
  },
);

workforceRouter.delete(
  '/shift-assignments/:id',
  requireRole('SUPER_ADMIN', 'HR_MANAGER'),
  async (req: AuthRequest, res) => {
    try {
      const companyId = req.auth!.companyId!;
      const id = Number(req.params['id']);
      await db.delete(shiftAssignments).where(and(eq(shiftAssignments.id, id), eq(shiftAssignments.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete assignment error:', err instanceof Error ? err.message : 'failed');
      res.status(500).json({ error: 'Failed to remove shift assignment' });
    }
  },
);

workforceRouter.get('/weekly-schedules/:employeeId', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: 'Forbidden: Account identity scope is incomplete' });
      return;
    }
    const companyId = authCtx.companyId!;
    const employeeId = Number(req.params['employeeId']);

    if (authCtx.role === 'EMPLOYEE' && employeeId !== authCtx.employeeId) {
      res.status(403).json({ error: 'Forbidden: Cannot access another employee weekly schedule' });
      return;
    }

    const [targetEmp] = await db
      .select({ id: employees.id, departmentId: employees.departmentId })
      .from(employees)
      .where(and(eq(employees.id, employeeId), eq(employees.companyId, companyId)))
      .limit(1);

    if (!targetEmp) {
      res.status(404).json({ error: 'Employee not found' });
      return;
    }

    if (authCtx.role === 'SUPERVISOR' && targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
      res.status(403).json({ error: 'Forbidden: Employee is outside your assigned department' });
      return;
    }

    const rows = await db
      .select()
      .from(weeklySchedules)
      .where(and(eq(weeklySchedules.companyId, companyId), eq(weeklySchedules.employeeId, employeeId)));
    res.json({ schedules: rows });
  } catch (err) {
    console.error('Weekly schedules error:', err instanceof Error ? err.message : 'failed');
    res.status(500).json({ error: 'Failed to load weekly schedule' });
  }
});
