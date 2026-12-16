import { describe, expect, it } from 'vitest';
import {
  calculateAttendanceMetrics,
  resolveWorkDateForTimestamp,
  zonedDateTimeToUtc,
  type ShiftRule,
} from '../src/server/attendanceEngine.ts';
import { hashSecret, signSessionToken, verifySecret, verifySessionToken } from '../src/server/security.ts';

const MORNING_SHIFT: ShiftRule = {
  id: 1,
  name: 'Morning Shift',
  startTime: '09:00',
  endTime: '17:00',
  isOvernight: false,
  breakMinutes: 60,
  graceMinutes: 10,
  expectedHours: 7,
  overtimeEnabled: true,
  overtimeStartAfterMinutes: 30,
  applicableDays: [0, 1, 2, 3, 4],
};

const NIGHT_SHIFT: ShiftRule = {
  id: 2,
  name: 'Night Shift',
  startTime: '22:00',
  endTime: '06:00',
  isOvernight: true,
  breakMinutes: 45,
  graceMinutes: 15,
  expectedHours: 7.25,
  overtimeEnabled: true,
  overtimeStartAfterMinutes: 30,
  applicableDays: [0, 1, 2, 3, 4],
};

describe('Working Hours Calculation Engine', () => {
  it('calculates late arrival after grace period (09:20 with 10m grace = 10m late)', () => {
    const checkIn = zonedDateTimeToUtc('2026-03-10', '09:20', 'Africa/Cairo');
    const checkOut = zonedDateTimeToUtc('2026-03-10', '17:00', 'Africa/Cairo');

    const res = calculateAttendanceMetrics({
      workDate: '2026-03-10',
      checkInAt: checkIn,
      checkOutAt: checkOut,
      shift: MORNING_SHIFT,
      timeZone: 'Africa/Cairo',
    });

    expect(res.status).toBe('LATE');
    expect(res.lateMinutes).toBe(10);
    expect(res.breakMinutes).toBe(60);
    expect(res.workedMinutes).toBe(400); // 460 gross - 60 break
  });

  it('waives lateness when within grace period and awards overtime after threshold', () => {
    const checkIn = zonedDateTimeToUtc('2026-03-10', '09:08', 'Africa/Cairo');
    const checkOut = zonedDateTimeToUtc('2026-03-10', '18:08', 'Africa/Cairo');

    const res = calculateAttendanceMetrics({
      workDate: '2026-03-10',
      checkInAt: checkIn,
      checkOutAt: checkOut,
      shift: MORNING_SHIFT,
      timeZone: 'Africa/Cairo',
    });

    expect(res.lateMinutes).toBe(0);
    expect(res.overtimeMinutes).toBe(60);
    expect(res.status).toBe('OVERTIME');
  });

  it('handles overnight shifts spanning two calendar days accurately', () => {
    const checkIn = zonedDateTimeToUtc('2026-03-10', '22:05', 'Africa/Cairo');
    const checkOut = zonedDateTimeToUtc('2026-03-11', '06:05', 'Africa/Cairo');
    const resolvedWorkDate = resolveWorkDateForTimestamp(checkIn, NIGHT_SHIFT, 'Africa/Cairo');

    expect(resolvedWorkDate).toBe('2026-03-10');

    const res = calculateAttendanceMetrics({
      workDate: resolvedWorkDate,
      checkInAt: checkIn,
      checkOutAt: checkOut,
      shift: NIGHT_SHIFT,
      timeZone: 'Africa/Cairo',
    });

    expect(res.status).toBe('PRESENT');
    expect(res.lateMinutes).toBe(0);
    expect(res.earlyLeaveMinutes).toBe(0);
    expect(res.workedMinutes).toBe(435); // 480 gross - 45 break
  });

  it('anchors early-morning overnight check-in (01:10 AM) to previous calendar workDate', () => {
    const lateNightCheckIn = zonedDateTimeToUtc('2026-03-11', '01:10', 'Africa/Cairo');
    const resolved = resolveWorkDateForTimestamp(lateNightCheckIn, NIGHT_SHIFT, 'Africa/Cairo');
    expect(resolved).toBe('2026-03-10');
  });

  it('reduces late minutes when an approved LATE_ARRIVAL permission covers it', () => {
    const checkIn = zonedDateTimeToUtc('2026-03-10', '09:45', 'Africa/Cairo');
    const checkOut = zonedDateTimeToUtc('2026-03-10', '17:00', 'Africa/Cairo');

    const res = calculateAttendanceMetrics({
      workDate: '2026-03-10',
      checkInAt: checkIn,
      checkOutAt: checkOut,
      shift: MORNING_SHIFT,
      timeZone: 'Africa/Cairo',
      approvedPermissions: [
        { permissionType: 'LATE_ARRIVAL', startTime: '09:00', endTime: '09:45', durationMinutes: 45 },
      ],
    });

    expect(res.lateMinutes).toBe(0);
    expect(res.status).toBe('PRESENT');
  });
});

describe('Security, PIN Hashing & Session Token Verification', () => {
  it('hashes and verifies PINs using salted scrypt with timingSafeEqual', () => {
    const hash = hashSecret('4829');
    expect(hash).not.toBe('4829');
    expect(verifySecret('4829', hash)).toBe(true);
    expect(verifySecret('9999', hash)).toBe(false);
  });

  it('signs and verifies Bearer session tokens and rejects tampering', () => {
    const token = signSessionToken({
      userId: 7,
      uid: 'emp:1:VIV-1001',
      companyId: 1,
      role: 'HR_MANAGER',
      employeeId: 12,
    });
    const decoded = verifySessionToken(token);
    expect(decoded?.userId).toBe(7);
    expect(decoded?.role).toBe('HR_MANAGER');

    const tampered = `${token.slice(0, -3)}xyz`;
    expect(verifySessionToken(tampered)).toBeNull();
  });
});
