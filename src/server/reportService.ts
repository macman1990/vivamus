import { and, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendanceRecords,
  companies,
  companySettings,
  departments,
  employees,
  holidays,
  leaveRequests,
  leaveTypes,
  monthlyClosings,
  permissionRequests,
  shiftAssignments,
  shifts,
} from '../db/tables.ts';

export type MatrixCellStatus =
  | 'PRESENT'
  | 'LATE'
  | 'ABSENT'
  | 'LEAVE'
  | 'PERMISSION'
  | 'HOLIDAY'
  | 'DAY_OFF'
  | 'INCOMPLETE'
  | 'EARLY_LEAVE'
  | 'OVERTIME'
  | 'NOT_HIRED';

export interface DailyCell {
  date: string;
  status: MatrixCellStatus;
  recordId: number | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  note: string | null;
}

export interface EmployeeMonthlyRow {
  employeeId: number;
  employeeCode: string;
  fullName: string;
  fullNameAr: string | null;
  departmentName: string;
  departmentNameAr: string;
  departmentId: number | null;
  shiftName: string;
  shiftNameAr: string;
  shiftId: number | null;
  scheduledDays: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  totalLateMinutes: number;
  earlyLeaveDays: number;
  totalEarlyLeaveMinutes: number;
  annualLeaveDays: number;
  sickLeaveDays: number;
  unpaidLeaveDays: number;
  approvedPermissionHours: number;
  overtimeHours: number;
  totalWorkingHours: number;
  attendanceRate: number;
  cells: DailyCell[];
}

export async function generateMonthlyReport(params: {
  companyId: number;
  year: number;
  month: number;
  departmentId?: number;
  employeeId?: number;
  shiftId?: number;
}) {
  const { companyId, year, month, departmentId, employeeId, shiftId } = params;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;

  const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
  const [settings] = await db.select().from(companySettings).where(eq(companySettings.companyId, companyId)).limit(1);
  const deptRows = await db.select().from(departments).where(eq(departments.companyId, companyId));
  const shiftRows = await db.select().from(shifts).where(eq(shifts.companyId, companyId));
  const ltRows = await db.select().from(leaveTypes).where(eq(leaveTypes.companyId, companyId));

  let empRows = await db.select().from(employees).where(eq(employees.companyId, companyId));
  if (departmentId) empRows = empRows.filter((e) => e.departmentId === departmentId);
  if (employeeId) empRows = empRows.filter((e) => e.id === employeeId);

  const assignmentRows = await db
    .select()
    .from(shiftAssignments)
    .where(eq(shiftAssignments.companyId, companyId));

  const attRows = await db
    .select()
    .from(attendanceRecords)
    .where(
      and(
        eq(attendanceRecords.companyId, companyId),
        gte(attendanceRecords.workDate, startDate),
        lte(attendanceRecords.workDate, endDate),
      ),
    );

  const leaveRows = await db
    .select()
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.companyId, companyId),
        eq(leaveRequests.status, 'APPROVED'),
        lte(leaveRequests.startDate, endDate),
        gte(leaveRequests.endDate, startDate),
      ),
    );

  const permRows = await db
    .select()
    .from(permissionRequests)
    .where(
      and(
        eq(permissionRequests.companyId, companyId),
        eq(permissionRequests.status, 'APPROVED'),
        gte(permissionRequests.permissionDate, startDate),
        lte(permissionRequests.permissionDate, endDate),
      ),
    );

  const holidayRows = await db
    .select()
    .from(holidays)
    .where(
      and(
        eq(holidays.companyId, companyId),
        gte(holidays.holidayDate, startDate),
        lte(holidays.holidayDate, endDate),
      ),
    );

  const closingRows = await db
    .select()
    .from(monthlyClosings)
    .where(
      and(
        eq(monthlyClosings.companyId, companyId),
        eq(monthlyClosings.year, year),
        eq(monthlyClosings.month, month),
      ),
    );
  const latestClosing = closingRows.sort((a, b) => b.version - a.version)[0] ?? null;

  const deptMap = new Map(deptRows.map((d) => [d.id, d]));
  const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));
  const ltMap = new Map(ltRows.map((lt) => [lt.id, lt]));
  const defaultWorkingDays = settings?.workingDays ?? [0, 1, 2, 3, 4];

  const todayStr = new Date().toISOString().slice(0, 10);

  const employeeReports: EmployeeMonthlyRow[] = [];

  for (const emp of empRows) {
    // Find latest shift assignment
    const empAssigns = assignmentRows
      .filter((a) => a.employeeId === emp.id)
      .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
    const currentAssign = empAssigns[0];
    const assignedShift = currentAssign ? shiftMap.get(currentAssign.shiftId) ?? null : null;

    if (shiftId && assignedShift?.id !== shiftId) {
      continue;
    }

    const dept = emp.departmentId ? deptMap.get(emp.departmentId) : null;
    const empWorkingDays = emp.weeklyWorkingDays ?? dept?.customWorkingDays ?? assignedShift?.applicableDays ?? defaultWorkingDays;

    const cells: DailyCell[] = [];
    let scheduledDays = 0;
    let presentDays = 0;
    let absentDays = 0;
    let lateDays = 0;
    let totalLateMinutes = 0;
    let earlyLeaveDays = 0;
    let totalEarlyLeaveMinutes = 0;
    let annualLeaveDays = 0;
    let sickLeaveDays = 0;
    let unpaidLeaveDays = 0;
    let approvedPermissionMinutes = 0;
    let overtimeMinutes = 0;
    let workedMinutes = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (dateStr < emp.hireDate || (emp.archivedAt && dateStr > emp.archivedAt.toISOString().slice(0, 10))) {
        cells.push({
          date: dateStr,
          status: 'NOT_HIRED',
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: null,
        });
        continue;
      }

      const dow = new Date(`${dateStr}T12:00:00Z`).getUTCDay();
      const rec = attRows.find((r) => r.employeeId === emp.id && r.workDate === dateStr);
      const leave = leaveRows.find((l) => l.employeeId === emp.id && dateStr >= l.startDate && dateStr <= l.endDate);
      const dayPerms = permRows.filter((p) => p.employeeId === emp.id && p.permissionDate === dateStr);
      const holiday = holidayRows.find(
        (h) => h.holidayDate === dateStr && (!h.departmentId || h.departmentId === emp.departmentId),
      );

      for (const p of dayPerms) {
        approvedPermissionMinutes += p.durationMinutes;
      }

      if (rec) {
        scheduledDays++;
        workedMinutes += rec.workedMinutes;
        overtimeMinutes += rec.overtimeMinutes;
        totalLateMinutes += rec.lateMinutes;
        totalEarlyLeaveMinutes += rec.earlyLeaveMinutes;
        if (rec.lateMinutes > 0) lateDays++;
        if (rec.earlyLeaveMinutes > 0) earlyLeaveDays++;

        if (rec.status === 'INCOMPLETE') {
          cells.push({
            date: dateStr,
            status: 'INCOMPLETE',
            recordId: rec.id,
            checkInAt: rec.checkInAt ? rec.checkInAt.toISOString() : null,
            checkOutAt: null,
            workedMinutes: rec.workedMinutes,
            lateMinutes: rec.lateMinutes,
            earlyLeaveMinutes: rec.earlyLeaveMinutes,
            overtimeMinutes: rec.overtimeMinutes,
            note: rec.notes,
          });
        } else {
          presentDays++;
          const cellStatus: MatrixCellStatus =
            rec.status === 'LATE'
              ? 'LATE'
              : rec.status === 'EARLY_LEAVE'
                ? 'EARLY_LEAVE'
                : rec.status === 'OVERTIME'
                  ? 'OVERTIME'
                  : 'PRESENT';
          cells.push({
            date: dateStr,
            status: cellStatus,
            recordId: rec.id,
            checkInAt: rec.checkInAt ? rec.checkInAt.toISOString() : null,
            checkOutAt: rec.checkOutAt ? rec.checkOutAt.toISOString() : null,
            workedMinutes: rec.workedMinutes,
            lateMinutes: rec.lateMinutes,
            earlyLeaveMinutes: rec.earlyLeaveMinutes,
            overtimeMinutes: rec.overtimeMinutes,
            note: rec.notes,
          });
        }
        continue;
      }

      if (holiday && holiday.holidayType !== 'SPECIAL_WORKDAY') {
        cells.push({
          date: dateStr,
          status: 'HOLIDAY',
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: holiday.name,
        });
        continue;
      }

      if (leave) {
        scheduledDays++;
        const lt = ltMap.get(leave.leaveTypeId);
        if (lt?.code === 'SICK') sickLeaveDays++;
        else if (lt?.code === 'UNPAID') unpaidLeaveDays++;
        else annualLeaveDays++;
        cells.push({
          date: dateStr,
          status: 'LEAVE',
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: lt?.name ?? 'Approved Leave',
        });
        continue;
      }

      const isWorkingDay = empWorkingDays.includes(dow) || holiday?.holidayType === 'SPECIAL_WORKDAY';
      if (!isWorkingDay) {
        cells.push({
          date: dateStr,
          status: 'DAY_OFF',
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: null,
        });
        continue;
      }

      if (dayPerms.length > 0 && dateStr <= todayStr) {
        scheduledDays++;
        cells.push({
          date: dateStr,
          status: 'PERMISSION',
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: dayPerms[0]!.reason,
        });
        continue;
      }

      if (dateStr < todayStr) {
        scheduledDays++;
        absentDays++;
        cells.push({
          date: dateStr,
          status: 'ABSENT',
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: null,
        });
      } else {
        // Future scheduled day in month
        scheduledDays++;
        cells.push({
          date: dateStr,
          status: 'DAY_OFF',
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: 'Scheduled',
        });
      }
    }

    const effectiveWorkingTarget = Math.max(1, scheduledDays - annualLeaveDays - sickLeaveDays - unpaidLeaveDays);
    const attendanceRate = Math.min(100, Math.round((presentDays / effectiveWorkingTarget) * 1000) / 10);

    employeeReports.push({
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      fullNameAr: emp.fullNameAr,
      departmentName: dept?.name ?? 'Unassigned',
      departmentNameAr: dept?.nameAr ?? dept?.name ?? 'غير محدد',
      departmentId: emp.departmentId,
      shiftName: assignedShift?.name ?? 'Unassigned',
      shiftNameAr: assignedShift?.nameAr ?? assignedShift?.name ?? 'غير محدد',
      shiftId: assignedShift?.id ?? null,
      scheduledDays,
      presentDays,
      absentDays,
      lateDays,
      totalLateMinutes,
      earlyLeaveDays,
      totalEarlyLeaveMinutes,
      annualLeaveDays,
      sickLeaveDays,
      unpaidLeaveDays,
      approvedPermissionHours: Math.round((approvedPermissionMinutes / 60) * 100) / 100,
      overtimeHours: Math.round((overtimeMinutes / 60) * 100) / 100,
      totalWorkingHours: Math.round((workedMinutes / 60) * 100) / 100,
      attendanceRate,
      cells,
    });
  }

  const totalEmployees = employeeReports.length;
  const totalScheduledDays = employeeReports.reduce((s, r) => s + r.scheduledDays, 0);
  const totalPresentDays = employeeReports.reduce((s, r) => s + r.presentDays, 0);
  const totalAbsentDays = employeeReports.reduce((s, r) => s + r.absentDays, 0);
  const totalLateArrivals = employeeReports.reduce((s, r) => s + r.lateDays, 0);
  const totalLeaveDays = employeeReports.reduce((s, r) => s + r.annualLeaveDays + r.sickLeaveDays + r.unpaidLeaveDays, 0);
  const totalPermissionHours = Math.round(employeeReports.reduce((s, r) => s + r.approvedPermissionHours, 0) * 100) / 100;
  const totalOvertimeHours = Math.round(employeeReports.reduce((s, r) => s + r.overtimeHours, 0) * 100) / 100;
  const averageAttendanceRate =
    totalEmployees > 0
      ? Math.round((employeeReports.reduce((s, r) => s + r.attendanceRate, 0) / totalEmployees) * 10) / 10
      : 0;
  const totalLateMinAll = employeeReports.reduce((s, r) => s + r.totalLateMinutes, 0);
  const averageLatenessMinutes = totalLateArrivals > 0 ? Math.round(totalLateMinAll / totalLateArrivals) : 0;

  return {
    companyName: company?.name ?? 'Vivamus',
    companyNameAr: company?.nameAr ?? company?.name ?? 'فيفاموس',
    year,
    month,
    daysInMonth,
    closing: latestClosing,
    summary: {
      totalEmployees,
      totalScheduledDays,
      totalPresentDays,
      totalAbsentDays,
      totalLateArrivals,
      totalLeaveDays,
      totalPermissionHours,
      totalOvertimeHours,
      averageAttendanceRate,
      averageLatenessMinutes,
    },
    employees: employeeReports,
  };
}
