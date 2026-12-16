import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendanceEvents,
  attendanceRecords,
  companies,
  departments,
  employees,
  holidays,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  permissionRequests,
  positions,
  shiftAssignments,
  shifts,
  users,
} from '../db/tables.ts';
import { hashSecret } from './security.ts';
import { addDaysToDateStr, getZonedDateParts, zonedDateTimeToUtc } from './attendanceEngine.ts';

export async function ensureDefaultLeaveTypes(companyId: number): Promise<void> {
  const existing = await db
    .select()
    .from(leaveTypes)
    .where(eq(leaveTypes.companyId, companyId));

  if (existing.length > 0) return;

  await db.insert(leaveTypes).values([
    {
      companyId,
      code: 'ANNUAL',
      name: 'Annual Leave',
      nameAr: 'إجازة سنوية',
      defaultAnnualDays: 21,
      isPaid: true,
      requiresAttachment: false,
      color: '#2563EB',
      isActive: true,
    },
    {
      companyId,
      code: 'SICK',
      name: 'Sick Leave',
      nameAr: 'إجازة مرضية',
      defaultAnnualDays: 14,
      isPaid: true,
      requiresAttachment: true,
      color: '#DC2626',
      isActive: true,
    },
    {
      companyId,
      code: 'EMERGENCY',
      name: 'Emergency Leave',
      nameAr: 'إجازة عارضة',
      defaultAnnualDays: 7,
      isPaid: true,
      requiresAttachment: false,
      color: '#D97706',
      isActive: true,
    },
    {
      companyId,
      code: 'UNPAID',
      name: 'Unpaid Leave',
      nameAr: 'إجازة بدون راتب',
      defaultAnnualDays: 30,
      isPaid: false,
      requiresAttachment: false,
      color: '#64748B',
      isActive: true,
    },
  ]);
}

export async function seedVivamusDemoData(companyId: number, adminUserId: number, timeZone: string): Promise<void> {
  await ensureDefaultLeaveTypes(companyId);

  const existingDepts = await db.select().from(departments).where(eq(departments.companyId, companyId));
  let opsDept = existingDepts.find((d) => d.code === 'OPS') ?? existingDepts[0];
  let engDept = existingDepts.find((d) => d.code === 'ENG');
  let hrDept = existingDepts.find((d) => d.code === 'HR');

  if (!opsDept) {
    const [inserted] = await db
      .insert(departments)
      .values({
        companyId,
        name: 'Operations',
        nameAr: 'العمليات',
        code: 'OPS',
        description: 'Core operational logistics and branch management',
        isDemo: true,
      })
      .returning();
    opsDept = inserted;
  }
  if (!engDept) {
    const [inserted] = await db
      .insert(departments)
      .values({
        companyId,
        name: 'Engineering & IT',
        nameAr: 'الهندسة وتقنية المعلومات',
        code: 'ENG',
        description: 'Software engineering, systems, and infrastructure',
        isDemo: true,
      })
      .returning();
    engDept = inserted;
  }
  if (!hrDept) {
    const [inserted] = await db
      .insert(departments)
      .values({
        companyId,
        name: 'People & HR',
        nameAr: 'الموارد البشرية',
        code: 'HR',
        description: 'Talent, payroll, and compliance',
        isDemo: true,
      })
      .returning();
    hrDept = inserted;
  }

  // Positions
  const existingPos = await db.select().from(positions).where(eq(positions.companyId, companyId));
  let posEng = existingPos[0];
  let posOps = existingPos[1];
  let posHr = existingPos[2];
  if (existingPos.length === 0) {
    const insertedPos = await db
      .insert(positions)
      .values([
        { companyId, departmentId: engDept!.id, title: 'Software Team Lead', titleAr: 'قائد فريق البرمجة', level: 'Lead', isDemo: true },
        { companyId, departmentId: opsDept!.id, title: 'Operations Specialist', titleAr: 'أخصائي عمليات', level: 'Senior', isDemo: true },
        { companyId, departmentId: hrDept!.id, title: 'HR Business Partner', titleAr: 'شريك أعمال الموارد البشرية', level: 'Manager', isDemo: true },
        { companyId, departmentId: engDept!.id, title: 'Systems Engineer', titleAr: 'مهندس أنظمة', level: 'Mid', isDemo: true },
      ])
      .returning();
    posEng = insertedPos[0];
    posOps = insertedPos[1];
    posHr = insertedPos[2];
  }

  // Shifts
  const existingShifts = await db.select().from(shifts).where(eq(shifts.companyId, companyId));
  let morningShift = existingShifts[0];
  let eveningShift = existingShifts[1];
  let nightShift = existingShifts[2];

  if (!morningShift) {
    const [s] = await db
      .insert(shifts)
      .values({
        companyId,
        name: 'Morning Shift',
        nameAr: 'الوردية الصباحية',
        shiftType: 'FIXED',
        startTime: '09:00',
        endTime: '17:00',
        isOvernight: false,
        breakMinutes: 60,
        graceMinutes: 15,
        expectedHours: '7.00',
        overtimeEnabled: true,
        overtimeStartAfterMinutes: 30,
        applicableDays: [0, 1, 2, 3, 4],
        color: '#2563EB',
        isDemo: true,
      })
      .returning();
    morningShift = s;
  }
  if (!eveningShift) {
    const [s] = await db
      .insert(shifts)
      .values({
        companyId,
        name: 'Evening Shift',
        nameAr: 'الوردية المسائية',
        shiftType: 'FIXED',
        startTime: '14:00',
        endTime: '22:00',
        isOvernight: false,
        breakMinutes: 45,
        graceMinutes: 15,
        expectedHours: '7.25',
        overtimeEnabled: true,
        overtimeStartAfterMinutes: 30,
        applicableDays: [0, 1, 2, 3, 4],
        color: '#7C3AED',
        isDemo: true,
      })
      .returning();
    eveningShift = s;
  }
  if (!nightShift) {
    const [s] = await db
      .insert(shifts)
      .values({
        companyId,
        name: 'Night Shift',
        nameAr: 'الوردية الليلية',
        shiftType: 'ROTATING',
        startTime: '22:00',
        endTime: '06:00',
        isOvernight: true,
        breakMinutes: 45,
        graceMinutes: 15,
        expectedHours: '7.25',
        overtimeEnabled: true,
        overtimeStartAfterMinutes: 30,
        applicableDays: [0, 1, 2, 3, 4],
        color: '#0F172A',
        isDemo: true,
      })
      .returning();
    nightShift = s;
  }

  // Employees (Demo PIN: 1234 for sample testing)
  const existingEmps = await db.select().from(employees).where(eq(employees.companyId, companyId));
  if (existingEmps.length > 0) return;

  const demoPinHash = hashSecret('1234');
  const demoEmployeesData = [
    {
      employeeCode: 'VIV-1001',
      fullName: 'Nadia El-Masry',
      fullNameAr: 'نادية المصري',
      phone: '+20 100 234 5601',
      email: 'nadia.elmasry@vivamus.example',
      departmentId: hrDept!.id,
      positionId: posHr!.id,
      hireDate: '2024-01-15',
      avatarUrl: '/src/assets/images/avatar_admin_director_1797430068297.jpg',
      role: 'HR_MANAGER',
      shiftId: morningShift!.id,
    },
    {
      employeeCode: 'VIV-1002',
      fullName: 'Karim Mansour',
      fullNameAr: 'كريم منصور',
      phone: '+20 100 234 5602',
      email: 'karim.mansour@vivamus.example',
      departmentId: opsDept!.id,
      positionId: posOps!.id,
      hireDate: '2024-03-01',
      avatarUrl: '/src/assets/images/avatar_employee_male_1797430067015.jpg',
      role: 'SUPERVISOR',
      shiftId: morningShift!.id,
    },
    {
      employeeCode: 'VIV-1003',
      fullName: 'Salma Hassan',
      fullNameAr: 'سلمى حسن',
      phone: '+20 100 234 5603',
      email: 'salma.hassan@vivamus.example',
      departmentId: engDept!.id,
      positionId: posEng!.id,
      hireDate: '2024-05-12',
      avatarUrl: '/src/assets/images/avatar_employee_female_1797430066541.jpg',
      role: 'EMPLOYEE',
      shiftId: morningShift!.id,
    },
    {
      employeeCode: 'VIV-1004',
      fullName: 'Omar Farouk',
      fullNameAr: 'عمر فاروق',
      phone: '+20 100 234 5604',
      email: 'omar.farouk@vivamus.example',
      departmentId: engDept!.id,
      positionId: posEng!.id,
      hireDate: '2025-01-10',
      avatarUrl: null,
      role: 'EMPLOYEE',
      shiftId: eveningShift!.id,
    },
    {
      employeeCode: 'VIV-1005',
      fullName: 'Youssef Nabil',
      fullNameAr: 'يوسف نبيل',
      phone: '+20 100 234 5605',
      email: 'youssef.nabil@vivamus.example',
      departmentId: opsDept!.id,
      positionId: posOps!.id,
      hireDate: '2025-04-01',
      avatarUrl: null,
      role: 'EMPLOYEE',
      shiftId: nightShift!.id,
    },
    {
      employeeCode: 'VIV-1006',
      fullName: 'Mariam Adel',
      fullNameAr: 'مريم عادل',
      phone: '+20 100 234 5606',
      email: 'mariam.adel@vivamus.example',
      departmentId: opsDept!.id,
      positionId: posOps!.id,
      hireDate: '2025-06-15',
      avatarUrl: null,
      role: 'EMPLOYEE',
      shiftId: morningShift!.id,
    },
  ];

  const allLeaveTypes = await db.select().from(leaveTypes).where(eq(leaveTypes.companyId, companyId));
  const annualType = allLeaveTypes.find((lt) => lt.code === 'ANNUAL') ?? allLeaveTypes[0];
  const currentYear = Number(getZonedDateParts(new Date(), timeZone).dateStr.slice(0, 4));
  const todayStr = getZonedDateParts(new Date(), timeZone).dateStr;

  const createdEmployees: Array<{ id: number; code: string; shiftId: number }> = [];

  for (const emp of demoEmployeesData) {
    const [insertedEmp] = await db
      .insert(employees)
      .values({
        companyId,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        fullNameAr: emp.fullNameAr,
        phone: emp.phone,
        email: emp.email,
        departmentId: emp.departmentId,
        positionId: emp.positionId,
        employmentType: 'FULL_TIME',
        hireDate: emp.hireDate,
        status: 'ACTIVE',
        pinHash: demoPinHash,
        weeklyWorkingDays: [0, 1, 2, 3, 4],
        avatarUrl: emp.avatarUrl,
        notes: 'Sample demo employee (PIN: 1234)',
        isDemo: true,
      })
      .returning();

    createdEmployees.push({ id: insertedEmp!.id, code: emp.employeeCode, shiftId: emp.shiftId });

    // Create linked portal user
    await db
      .insert(users)
      .values({
        uid: `emp:${companyId}:${emp.employeeCode}`,
        companyId,
        email: emp.email,
        displayName: emp.fullName,
        role: emp.role,
        passwordHash: demoPinHash,
        employeeId: insertedEmp!.id,
        supervisorDepartmentId: emp.role === 'SUPERVISOR' ? emp.departmentId : null,
        avatarUrl: emp.avatarUrl,
        isActive: true,
      })
      .onConflictDoNothing();

    // Assign shift
    await db.insert(shiftAssignments).values({
      companyId,
      employeeId: insertedEmp!.id,
      shiftId: emp.shiftId,
      effectiveFrom: emp.hireDate,
      isTemporary: false,
      assignedByUserId: adminUserId,
    });

    // Seed leave balances for current year
    for (const lt of allLeaveTypes) {
      await db.insert(leaveBalances).values({
        companyId,
        employeeId: insertedEmp!.id,
        leaveTypeId: lt.id,
        year: currentYear,
        initialDays: String(lt.defaultAnnualDays),
        accumulatedDays: '0.00',
        usedDays: '0.00',
      });
    }
  }

  // Generate realistic past 7 working days attendance + today's live state
  for (let offset = -7; offset <= 0; offset++) {
    const dStr = addDaysToDateStr(todayStr, offset);
    const dow = new Date(`${dStr}T12:00:00Z`).getUTCDay();
    if (dow === 5 || dow === 6) continue; // Fri/Sat off

    for (let i = 0; i < createdEmployees.length; i++) {
      const emp = createdEmployees[i]!;
      const isToday = offset === 0;

      if (isToday && i === 5) {
        // Leave one employee unchecked-in today for live dashboard contrast
        continue;
      }

      const isEvening = emp.code === 'VIV-1004';
      const isNight = emp.code === 'VIV-1005';
      const startTime = isNight ? '22:00' : isEvening ? '14:00' : '09:00';
      const lateMin = i === 2 && offset % 2 === 0 ? 22 : i === 3 && offset === -2 ? 10 : 0;

      const checkInBase = zonedDateTimeToUtc(dStr, startTime, timeZone);
      const checkInAt = new Date(checkInBase.getTime() + (lateMin > 0 ? (15 + lateMin) * 60000 : -4 * 60000));

      let checkOutAt: Date | null = null;
      let status = lateMin > 0 ? 'LATE' : 'PRESENT';
      let workedMinutes = 0;
      let overtimeMinutes = 0;

      if (!isToday || i < 2) {
        // Past days or checked out early
        const durationMin = i === 1 && offset === -1 ? 570 : 485;
        checkOutAt = new Date(checkInAt.getTime() + durationMin * 60000);
        workedMinutes = durationMin - 60;
        overtimeMinutes = i === 1 && offset === -1 ? 60 : 0;
        if (overtimeMinutes > 0 && lateMin === 0) status = 'OVERTIME';
      } else {
        // Currently working today
        status = lateMin > 0 ? 'LATE' : 'INCOMPLETE';
      }

      const [rec] = await db
        .insert(attendanceRecords)
        .values({
          companyId,
          employeeId: emp.id,
          workDate: dStr,
          shiftId: emp.shiftId,
          checkInAt,
          checkOutAt,
          status,
          workedMinutes,
          regularMinutes: Math.max(0, workedMinutes - overtimeMinutes),
          lateMinutes: lateMin,
          earlyLeaveMinutes: 0,
          overtimeMinutes,
          breakMinutes: checkOutAt ? 60 : 0,
          syncSource: 'ONLINE',
          isDemo: true,
        })
        .returning();

      if (rec) {
        await db.insert(attendanceEvents).values({
          companyId,
          attendanceRecordId: rec.id,
          employeeId: emp.id,
          eventType: 'CHECK_IN',
          eventTime: checkInAt,
          deviceInfo: 'Vivamus HQ Terminal 01',
        });
      }
    }
  }

  // Sample holiday & pending leave/permission requests
  await db.insert(holidays).values([
    {
      companyId,
      name: 'New Year Official Holiday',
      nameAr: 'عطلة رأس السنة الميلادية',
      holidayDate: `${currentYear + 1}-01-01`,
      holidayType: 'OFFICIAL',
      isRecurring: true,
      isDemo: true,
    },
    {
      companyId,
      name: 'Company Foundation Day',
      nameAr: 'يوم تأسيس الشركة',
      holidayDate: addDaysToDateStr(todayStr, 14),
      holidayType: 'COMPANY',
      isRecurring: false,
      isDemo: true,
    },
  ]);

  if (annualType && createdEmployees[2]) {
    await db.insert(leaveRequests).values({
      companyId,
      employeeId: createdEmployees[2].id,
      leaveTypeId: annualType.id,
      startDate: addDaysToDateStr(todayStr, 5),
      endDate: addDaysToDateStr(todayStr, 7),
      totalDays: '3.00',
      reason: 'Scheduled family travel',
      status: 'PENDING',
      isDemo: true,
    });
  }

  if (createdEmployees[3]) {
    await db.insert(permissionRequests).values({
      companyId,
      employeeId: createdEmployees[3].id,
      permissionDate: addDaysToDateStr(todayStr, 1),
      permissionType: 'MEDICAL',
      startTime: '14:00',
      endTime: '15:30',
      durationMinutes: 90,
      reason: 'Dental follow-up appointment',
      status: 'PENDING',
      isDemo: true,
    });
  }

  await db.update(companies).set({ isDemoData: true }).where(eq(companies.id, companyId));
}

export async function purgeDemoData(companyId: number): Promise<void> {
  await db.delete(attendanceRecords).where(and(eq(attendanceRecords.companyId, companyId), eq(attendanceRecords.isDemo, true)));
  await db.delete(leaveRequests).where(and(eq(leaveRequests.companyId, companyId), eq(leaveRequests.isDemo, true)));
  await db.delete(permissionRequests).where(and(eq(permissionRequests.companyId, companyId), eq(permissionRequests.isDemo, true)));
  await db.delete(holidays).where(and(eq(holidays.companyId, companyId), eq(holidays.isDemo, true)));
  await db.delete(employees).where(and(eq(employees.companyId, companyId), eq(employees.isDemo, true)));
  await db.delete(shifts).where(and(eq(shifts.companyId, companyId), eq(shifts.isDemo, true)));
  await db.delete(positions).where(and(eq(positions.companyId, companyId), eq(positions.isDemo, true)));
  await db.delete(departments).where(and(eq(departments.companyId, companyId), eq(departments.isDemo, true)));
  await db.update(companies).set({ isDemoData: false }).where(eq(companies.id, companyId));
}
