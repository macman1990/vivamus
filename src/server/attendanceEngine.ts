export interface ShiftRule {
  id: number;
  name: string;
  nameAr?: string | null;
  shiftType?: string; // FIXED | OVERNIGHT | FLEXIBLE
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  isOvernight: boolean;
  breakMinutes: number;
  graceMinutes: number;
  expectedHours: number;
  overtimeEnabled: boolean;
  overtimeStartAfterMinutes: number;
  applicableDays: number[];
}

export interface ApprovedPermissionWindow {
  permissionType: string;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  durationMinutes: number;
}

export interface CalculationResult {
  status: 'PRESENT' | 'LATE' | 'EARLY_LEAVE' | 'OVERTIME' | 'INCOMPLETE';
  workedMinutes: number;
  regularMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  breakMinutes: number;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  return h * 60 + m;
}

/**
 * Formats a Date into YYYY-MM-DD and HH:mm in a specific IANA timezone (e.g. Africa/Cairo).
 */
export function getZonedDateParts(date: Date, timeZone: string): {
  dateStr: string;
  timeStr: string;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  minutesOfDay: number;
} {
  const safeTz = timeZone || 'Africa/Cairo';
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hourNum = Number(map['hour'] === '24' ? '0' : map['hour'] ?? '0');
  const minNum = Number(map['minute'] ?? '0');
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    dateStr: `${map['year']}-${map['month']}-${map['day']}`,
    timeStr: `${String(hourNum).padStart(2, '0')}:${String(minNum).padStart(2, '0')}`,
    dayOfWeek: weekdayMap[map['weekday'] ?? 'Sun'] ?? 0,
    minutesOfDay: hourNum * 60 + minNum,
  };
}

/**
 * Converts a local YYYY-MM-DD + HH:mm in a target IANA timezone into a UTC Date.
 */
export function zonedDateTimeToUtc(dateStr: string, timeStr: string, timeZone: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const utcGuess = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0));

  const zonedCheck = new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(utcGuess);

  const map: Record<string, string> = {};
  for (const p of zonedCheck) map[p.type] = p.value;
  const zh = Number(map['hour'] === '24' ? '0' : map['hour'] ?? '0');
  const zMin = Number(map['minute'] ?? '0');
  const zDate = Date.UTC(
    Number(map['year']),
    Number(map['month']) - 1,
    Number(map['day']),
    zh,
    zMin,
    0,
  );

  const offsetMs = zDate - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offsetMs);
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Resolves the workDate (YYYY-MM-DD) for a check-in timestamp considering overnight shifts.
 * If an employee checks in at 01:30 AM for a Night Shift (22:00 - 06:00), it belongs to yesterday's shift!
 */
export function resolveWorkDateForTimestamp(
  timestamp: Date,
  shift: Pick<ShiftRule, 'startTime' | 'endTime' | 'isOvernight'>,
  timeZone: string,
): string {
  const parts = getZonedDateParts(timestamp, timeZone);
  if (!shift.isOvernight) {
    return parts.dateStr;
  }
  const endMin = parseTimeToMinutes(shift.endTime);
  // If check-in occurs in the early morning before shift end + 2h buffer, anchor to previous day
  if (parts.minutesOfDay <= endMin + 120) {
    return addDaysToDateStr(parts.dateStr, -1);
  }
  return parts.dateStr;
}

/**
 * Core deterministic attendance calculation engine.
 * Handles grace periods, overnight shifts, break deductions, early departures,
 * overtime thresholds, and approved late-arrival / early-departure permissions.
 */
export function calculateAttendanceMetrics(params: {
  workDate: string;
  checkInAt: Date;
  checkOutAt: Date | null;
  shift: ShiftRule;
  timeZone: string;
  approvedPermissions?: ApprovedPermissionWindow[];
}): CalculationResult {
  const { workDate, checkInAt, checkOutAt, shift, timeZone, approvedPermissions = [] } = params;

  const shiftStartUtc = zonedDateTimeToUtc(workDate, shift.startTime, timeZone);
  const endDateStr = shift.isOvernight ? addDaysToDateStr(workDate, 1) : workDate;
  const shiftEndUtc = zonedDateTimeToUtc(endDateStr, shift.endTime, timeZone);
  const isFlexible = shift.shiftType === 'FLEXIBLE';

  // Apply approved permissions covering start/end of shift
  let permissionWaivedLateMin = 0;
  let permissionWaivedEarlyMin = 0;
  for (const perm of approvedPermissions) {
    if (perm.permissionType === 'LATE_ARRIVAL' || perm.permissionType === 'PERSONAL' || perm.permissionType === 'MEDICAL') {
      permissionWaivedLateMin += perm.durationMinutes;
    }
    if (perm.permissionType === 'EARLY_DEPARTURE' || perm.permissionType === 'PERSONAL' || perm.permissionType === 'MEDICAL') {
      permissionWaivedEarlyMin += perm.durationMinutes;
    }
  }

  // 1. Late arrival calculation (skipped in FLEXIBLE mode where daily duration governs)
  let lateMinutes = 0;
  if (!isFlexible) {
    const rawArrivalDiffMin = Math.floor((checkInAt.getTime() - shiftStartUtc.getTime()) / 60000);
    if (rawArrivalDiffMin > shift.graceMinutes) {
      lateMinutes = rawArrivalDiffMin - shift.graceMinutes;
    }
    lateMinutes = Math.max(0, lateMinutes - permissionWaivedLateMin);
  }

  if (!checkOutAt) {
    return {
      status: lateMinutes > 0 ? 'LATE' : 'INCOMPLETE',
      workedMinutes: 0,
      regularMinutes: 0,
      lateMinutes,
      earlyLeaveMinutes: 0,
      overtimeMinutes: 0,
      breakMinutes: 0,
    };
  }

  // 2. Gross & net worked duration
  const grossMinutes = Math.max(0, Math.floor((checkOutAt.getTime() - checkInAt.getTime()) / 60000));
  const expectedNetMinutes = Math.round(shift.expectedHours * 60);

  // Deduct break only if worked longer than 4 hours (240 min), capped so worked never goes negative
  const appliedBreak = grossMinutes > 240 ? Math.min(shift.breakMinutes, grossMinutes - 60) : 0;
  const netWorkedMinutes = Math.max(0, grossMinutes - appliedBreak);

  // 3. Early departure calculation (in FLEXIBLE mode, shortfall against expected daily minutes)
  const rawEarlyMin = isFlexible
    ? expectedNetMinutes - netWorkedMinutes
    : Math.floor((shiftEndUtc.getTime() - checkOutAt.getTime()) / 60000);
  const earlyLeaveMinutes = rawEarlyMin > 0 ? Math.max(0, rawEarlyMin - permissionWaivedEarlyMin) : 0;

  // 4. Overtime calculation
  let overtimeMinutes = 0;
  if (shift.overtimeEnabled) {
    const excessNet = netWorkedMinutes - expectedNetMinutes;
    const candidateOvertime = isFlexible
      ? Math.max(0, excessNet)
      : Math.min(
          Math.max(0, Math.floor((checkOutAt.getTime() - shiftEndUtc.getTime()) / 60000)),
          Math.max(0, excessNet),
        );
    if (candidateOvertime >= shift.overtimeStartAfterMinutes) {
      overtimeMinutes = candidateOvertime;
    }
  }

  const regularMinutes = Math.max(0, netWorkedMinutes - overtimeMinutes);

  // 5. Determine primary status
  let status: CalculationResult['status'] = 'PRESENT';
  if (lateMinutes > 0) {
    status = 'LATE';
  } else if (earlyLeaveMinutes > 0) {
    status = 'EARLY_LEAVE';
  } else if (overtimeMinutes > 0) {
    status = 'OVERTIME';
  }

  return {
    status,
    workedMinutes: netWorkedMinutes,
    regularMinutes,
    lateMinutes,
    earlyLeaveMinutes,
    overtimeMinutes,
    breakMinutes: appliedBreak,
  };
}
