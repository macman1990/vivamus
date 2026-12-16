import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export const companies = pgTable('companies', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  nameAr: text('name_ar'),
  slug: text('slug').notNull().unique(),
  logoUrl: text('logo_url'),
  address: text('address'),
  phone: text('phone'),
  email: text('email'),
  timezone: text('timezone').notNull().default('Africa/Cairo'),
  subscriptionTier: text('subscription_tier').notNull().default('ENTERPRISE'),
  licenseKey: text('license_key'),
  licenseStatus: text('license_status').notNull().default('ACTIVE'),
  trialEndsAt: timestamp('trial_ends_at'),
  setupCompleted: boolean('setup_completed').notNull().default(false),
  isDemoData: boolean('is_demo_data').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const companySettings = pgTable('company_settings', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  workingDays: jsonb('working_days').$type<number[]>().notNull().default([0, 1, 2, 3, 4]),
  standardDailyHours: numeric('standard_daily_hours', { precision: 5, scale: 2 }).notNull().default('8.00'),
  defaultGraceMinutes: integer('default_grace_minutes').notNull().default(15),
  defaultBreakMinutes: integer('default_break_minutes').notNull().default(60),
  overtimeThresholdMinutes: integer('overtime_threshold_minutes').notNull().default(30),
  overtimeMultiplier: numeric('overtime_multiplier', { precision: 4, scale: 2 }).notNull().default('1.50'),
  maxMonthlyPermissionHours: integer('max_monthly_permission_hours').notNull().default(8),
  allowEarlyCheckinMinutes: integer('allow_early_checkin_minutes').notNull().default(120),
  autoMarkIncompleteAfterHours: integer('auto_mark_incomplete_after_hours').notNull().default(16),
  monthlyClosingDay: integer('monthly_closing_day').notNull().default(28),
  requireReasonForCorrection: boolean('require_reason_for_correction').notNull().default(true),
  kioskEnabled: boolean('kiosk_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const systemConfig = pgTable('system_config', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  description: text('description'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const departments = pgTable(
  'departments',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    nameAr: text('name_ar'),
    code: text('code').notNull(),
    description: text('description'),
    customWorkingDays: jsonb('custom_working_days').$type<number[] | null>(),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('departments_company_code_idx').on(table.companyId, table.code),
  ],
);

export const positions = pgTable('positions', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  departmentId: integer('department_id').references(() => departments.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  titleAr: text('title_ar'),
  level: text('level'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employees = pgTable(
  'employees',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    employeeCode: text('employee_code').notNull(),
    fullName: text('full_name').notNull(),
    fullNameAr: text('full_name_ar'),
    phone: text('phone'),
    email: text('email'),
    departmentId: integer('department_id').references(() => departments.id, { onDelete: 'set null' }),
    positionId: integer('position_id').references(() => positions.id, { onDelete: 'set null' }),
    employmentType: text('employment_type').notNull().default('FULL_TIME'),
    hireDate: date('hire_date').notNull(),
    status: text('status').notNull().default('ACTIVE'),
    pinHash: text('pin_hash').notNull(),
    weeklyWorkingDays: jsonb('weekly_working_days').$type<number[] | null>(),
    avatarUrl: text('avatar_url'),
    notes: text('notes'),
    isDemo: boolean('is_demo').notNull().default(false),
    archivedAt: timestamp('archived_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('employees_company_code_idx').on(table.companyId, table.employeeCode),
    index('employees_company_dept_idx').on(table.companyId, table.departmentId),
  ],
);

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  companyId: integer('company_id').references(() => companies.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('EMPLOYEE'),
  passwordHash: text('password_hash'),
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  supervisorDepartmentId: integer('supervisor_department_id').references(() => departments.id, { onDelete: 'set null' }),
  avatarUrl: text('avatar_url'),
  isActive: boolean('is_active').notNull().default(true),
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until'),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shifts = pgTable('shifts', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  nameAr: text('name_ar'),
  shiftType: text('shift_type').notNull().default('FIXED'),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  isOvernight: boolean('is_overnight').notNull().default(false),
  breakMinutes: integer('break_minutes').notNull().default(60),
  graceMinutes: integer('grace_minutes').notNull().default(15),
  expectedHours: numeric('expected_hours', { precision: 5, scale: 2 }).notNull().default('8.00'),
  overtimeEnabled: boolean('overtime_enabled').notNull().default(true),
  overtimeStartAfterMinutes: integer('overtime_start_after_minutes').notNull().default(30),
  applicableDays: jsonb('applicable_days').$type<number[]>().notNull().default([0, 1, 2, 3, 4]),
  color: text('color').notNull().default('#2563EB'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shiftAssignments = pgTable(
  'shift_assignments',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: integer('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    shiftId: integer('shift_id')
      .references(() => shifts.id, { onDelete: 'cascade' })
      .notNull(),
    effectiveFrom: date('effective_from').notNull(),
    effectiveTo: date('effective_to'),
    isTemporary: boolean('is_temporary').notNull().default(false),
    assignedByUserId: integer('assigned_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('shift_assignments_emp_date_idx').on(table.employeeId, table.effectiveFrom),
  ],
);

export const weeklySchedules = pgTable(
  'weekly_schedules',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: integer('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(),
    isWorkingDay: boolean('is_working_day').notNull().default(true),
    customStartTime: text('custom_start_time'),
    customEndTime: text('custom_end_time'),
    shiftId: integer('shift_id').references(() => shifts.id, { onDelete: 'set null' }),
  },
  (table) => [
    uniqueIndex('weekly_schedules_emp_day_idx').on(table.employeeId, table.dayOfWeek),
  ],
);

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: integer('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    workDate: date('work_date').notNull(),
    shiftId: integer('shift_id').references(() => shifts.id, { onDelete: 'set null' }),
    checkInAt: timestamp('check_in_at'),
    checkOutAt: timestamp('check_out_at'),
    status: text('status').notNull().default('PRESENT'),
    workedMinutes: integer('worked_minutes').notNull().default(0),
    regularMinutes: integer('regular_minutes').notNull().default(0),
    lateMinutes: integer('late_minutes').notNull().default(0),
    earlyLeaveMinutes: integer('early_leave_minutes').notNull().default(0),
    overtimeMinutes: integer('overtime_minutes').notNull().default(0),
    breakMinutes: integer('break_minutes').notNull().default(0),
    isManualOverride: boolean('is_manual_override').notNull().default(false),
    syncSource: text('sync_source').notNull().default('ONLINE'),
    clientTxId: text('client_tx_id'),
    notes: text('notes'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_company_emp_date_idx').on(table.companyId, table.employeeId, table.workDate),
    index('attendance_company_date_idx').on(table.companyId, table.workDate),
  ],
);

export const attendanceEvents = pgTable('attendance_events', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  attendanceRecordId: integer('attendance_record_id').references(() => attendanceRecords.id, { onDelete: 'cascade' }),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  eventType: text('event_type').notNull(),
  eventTime: timestamp('event_time').defaultNow().notNull(),
  originalValue: jsonb('original_value').$type<Record<string, unknown> | null>(),
  updatedValue: jsonb('updated_value').$type<Record<string, unknown> | null>(),
  reason: text('reason'),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  deviceInfo: text('device_info'),
  clientTxId: text('client_tx_id').unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const leaveTypes = pgTable(
  'leave_types',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    nameAr: text('name_ar'),
    defaultAnnualDays: integer('default_annual_days').notNull().default(21),
    isPaid: boolean('is_paid').notNull().default(true),
    requiresAttachment: boolean('requires_attachment').notNull().default(false),
    color: text('color').notNull().default('#7C3AED'),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [
    uniqueIndex('leave_types_company_code_idx').on(table.companyId, table.code),
  ],
);

export const leaveBalances = pgTable(
  'leave_balances',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: integer('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    leaveTypeId: integer('leave_type_id')
      .references(() => leaveTypes.id, { onDelete: 'cascade' })
      .notNull(),
    year: integer('year').notNull(),
    initialDays: numeric('initial_days', { precision: 5, scale: 2 }).notNull().default('21.00'),
    accumulatedDays: numeric('accumulated_days', { precision: 5, scale: 2 }).notNull().default('0.00'),
    usedDays: numeric('used_days', { precision: 5, scale: 2 }).notNull().default('0.00'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('leave_balances_emp_type_year_idx').on(table.employeeId, table.leaveTypeId, table.year),
  ],
);

export const leaveRequests = pgTable('leave_requests', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  leaveTypeId: integer('leave_type_id')
    .references(() => leaveTypes.id, { onDelete: 'cascade' })
    .notNull(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  totalDays: numeric('total_days', { precision: 5, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  attachmentName: text('attachment_name'),
  status: text('status').notNull().default('PENDING'),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  reviewNotes: text('review_notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const permissionRequests = pgTable('permission_requests', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  permissionDate: date('permission_date').notNull(),
  permissionType: text('permission_type').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  reviewNotes: text('review_notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const holidays = pgTable('holidays', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  nameAr: text('name_ar'),
  holidayDate: date('holiday_date').notNull(),
  holidayType: text('holiday_type').notNull().default('OFFICIAL'),
  departmentId: integer('department_id').references(() => departments.id, { onDelete: 'set null' }),
  isRecurring: boolean('is_recurring').notNull().default(false),
  notes: text('notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const monthlyClosings = pgTable(
  'monthly_closings',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    status: text('status').notNull().default('CLOSED'),
    closedByUserId: integer('closed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    closedAt: timestamp('closed_at').defaultNow().notNull(),
    reopenedByUserId: integer('reopened_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    reopenedAt: timestamp('reopened_at'),
    reopenReason: text('reopen_reason'),
    snapshotSummary: jsonb('snapshot_summary').$type<Record<string, unknown> | null>(),
    version: integer('version').notNull().default(1),
  },
  (table) => [
    uniqueIndex('monthly_closings_company_ym_ver_idx').on(table.companyId, table.year, table.month, table.version),
  ],
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'cascade' }),
  targetRole: text('target_role'),
  title: text('title').notNull(),
  titleAr: text('title_ar'),
  message: text('message').notNull(),
  messageAr: text('message_ar'),
  category: text('category').notNull().default('SYSTEM'),
  referenceType: text('reference_type'),
  referenceId: integer('reference_id'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    companyId: integer('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorName: text('actor_name').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    oldValues: jsonb('old_values').$type<Record<string, unknown> | null>(),
    newValues: jsonb('new_values').$type<Record<string, unknown> | null>(),
    reason: text('reason'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_company_created_idx').on(table.companyId, table.createdAt),
  ],
);
