import { integer, real, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const companies = sqliteTable('companies', {
  id: integer('id').primaryKey({ autoIncrement: true }),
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
  trialEndsAt: integer('trial_ends_at', { mode: 'timestamp_ms' }),
  setupCompleted: integer('setup_completed', { mode: 'boolean' }).notNull().default(false),
  isDemoData: integer('is_demo_data', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const companySettings = sqliteTable('company_settings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  workingDays: text('working_days', { mode: 'json' }).$type<number[]>().notNull().$defaultFn(() => [0, 1, 2, 3, 4]),
  standardDailyHours: text('standard_daily_hours').notNull().default('8.00'),
  defaultGraceMinutes: integer('default_grace_minutes').notNull().default(15),
  defaultBreakMinutes: integer('default_break_minutes').notNull().default(60),
  overtimeThresholdMinutes: integer('overtime_threshold_minutes').notNull().default(30),
  overtimeMultiplier: text('overtime_multiplier').notNull().default('1.50'),
  maxMonthlyPermissionHours: integer('max_monthly_permission_hours').notNull().default(8),
  allowEarlyCheckinMinutes: integer('allow_early_checkin_minutes').notNull().default(120),
  autoMarkIncompleteAfterHours: integer('auto_mark_incomplete_after_hours').notNull().default(16),
  monthlyClosingDay: integer('monthly_closing_day').notNull().default(28),
  requireReasonForCorrection: integer('require_reason_for_correction', { mode: 'boolean' }).notNull().default(true),
  kioskEnabled: integer('kiosk_enabled', { mode: 'boolean' }).notNull().default(true),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const systemConfig = sqliteTable('system_config', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  key: text('key').notNull().unique(),
  value: text('value', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  description: text('description'),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const departments = sqliteTable(
  'departments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    nameAr: text('name_ar'),
    code: text('code').notNull(),
    description: text('description'),
    customWorkingDays: text('custom_working_days', { mode: 'json' }).$type<number[] | null>(),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
  },
  (table) => [uniqueIndex('departments_company_code_idx').on(table.companyId, table.code)],
);

export const positions = sqliteTable('positions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  departmentId: integer('department_id').references(() => departments.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  titleAr: text('title_ar'),
  level: text('level'),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const employees = sqliteTable(
  'employees',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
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
    hireDate: text('hire_date').notNull(),
    status: text('status').notNull().default('ACTIVE'),
    pinHash: text('pin_hash').notNull(),
    weeklyWorkingDays: text('weekly_working_days', { mode: 'json' }).$type<number[] | null>(),
    avatarUrl: text('avatar_url'),
    notes: text('notes'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
    archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
  },
  (table) => [
    uniqueIndex('employees_company_code_idx').on(table.companyId, table.employeeCode),
    index('employees_company_dept_idx').on(table.companyId, table.departmentId),
  ],
);

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  uid: text('uid').notNull().unique(),
  companyId: integer('company_id').references(() => companies.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('EMPLOYEE'),
  passwordHash: text('password_hash'),
  employeeId: integer('employee_id').references(() => employees.id, { onDelete: 'set null' }),
  supervisorDepartmentId: integer('supervisor_department_id').references(() => departments.id, { onDelete: 'set null' }),
  avatarUrl: text('avatar_url'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
  lockedUntil: integer('locked_until', { mode: 'timestamp_ms' }),
  lastLoginAt: integer('last_login_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const shifts = sqliteTable('shifts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  nameAr: text('name_ar'),
  shiftType: text('shift_type').notNull().default('FIXED'),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  isOvernight: integer('is_overnight', { mode: 'boolean' }).notNull().default(false),
  breakMinutes: integer('break_minutes').notNull().default(60),
  graceMinutes: integer('grace_minutes').notNull().default(15),
  expectedHours: text('expected_hours').notNull().default('8.00'),
  overtimeEnabled: integer('overtime_enabled', { mode: 'boolean' }).notNull().default(true),
  overtimeStartAfterMinutes: integer('overtime_start_after_minutes').notNull().default(30),
  applicableDays: text('applicable_days', { mode: 'json' }).$type<number[]>().notNull().$defaultFn(() => [0, 1, 2, 3, 4]),
  color: text('color').notNull().default('#2563EB'),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const shiftAssignments = sqliteTable(
  'shift_assignments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: integer('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    shiftId: integer('shift_id')
      .references(() => shifts.id, { onDelete: 'cascade' })
      .notNull(),
    effectiveFrom: text('effective_from').notNull(),
    effectiveTo: text('effective_to'),
    isTemporary: integer('is_temporary', { mode: 'boolean' }).notNull().default(false),
    assignedByUserId: integer('assigned_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
  },
  (table) => [index('shift_assignments_emp_date_idx').on(table.employeeId, table.effectiveFrom)],
);

export const weeklySchedules = sqliteTable(
  'weekly_schedules',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: integer('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    dayOfWeek: integer('day_of_week').notNull(),
    isWorkingDay: integer('is_working_day', { mode: 'boolean' }).notNull().default(true),
    customStartTime: text('custom_start_time'),
    customEndTime: text('custom_end_time'),
    shiftId: integer('shift_id').references(() => shifts.id, { onDelete: 'set null' }),
  },
  (table) => [uniqueIndex('weekly_schedules_emp_day_idx').on(table.employeeId, table.dayOfWeek)],
);

export const attendanceRecords = sqliteTable(
  'attendance_records',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    employeeId: integer('employee_id')
      .references(() => employees.id, { onDelete: 'cascade' })
      .notNull(),
    workDate: text('work_date').notNull(),
    shiftId: integer('shift_id').references(() => shifts.id, { onDelete: 'set null' }),
    checkInAt: integer('check_in_at', { mode: 'timestamp_ms' }),
    checkOutAt: integer('check_out_at', { mode: 'timestamp_ms' }),
    status: text('status').notNull().default('PRESENT'),
    workedMinutes: integer('worked_minutes').notNull().default(0),
    regularMinutes: integer('regular_minutes').notNull().default(0),
    lateMinutes: integer('late_minutes').notNull().default(0),
    earlyLeaveMinutes: integer('early_leave_minutes').notNull().default(0),
    overtimeMinutes: integer('overtime_minutes').notNull().default(0),
    breakMinutes: integer('break_minutes').notNull().default(0),
    isManualOverride: integer('is_manual_override', { mode: 'boolean' }).notNull().default(false),
    syncSource: text('sync_source').notNull().default('ONLINE'),
    clientTxId: text('client_tx_id'),
    notes: text('notes'),
    isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
  },
  (table) => [
    uniqueIndex('attendance_company_emp_date_idx').on(table.companyId, table.employeeId, table.workDate),
    index('attendance_company_date_idx').on(table.companyId, table.workDate),
  ],
);

export const attendanceEvents = sqliteTable('attendance_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  attendanceRecordId: integer('attendance_record_id').references(() => attendanceRecords.id, { onDelete: 'cascade' }),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  eventType: text('event_type').notNull(),
  eventTime: integer('event_time', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
  originalValue: text('original_value', { mode: 'json' }).$type<Record<string, unknown> | null>(),
  updatedValue: text('updated_value', { mode: 'json' }).$type<Record<string, unknown> | null>(),
  reason: text('reason'),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  deviceInfo: text('device_info'),
  clientTxId: text('client_tx_id').unique(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const leaveTypes = sqliteTable(
  'leave_types',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    nameAr: text('name_ar'),
    defaultAnnualDays: integer('default_annual_days').notNull().default(21),
    isPaid: integer('is_paid', { mode: 'boolean' }).notNull().default(true),
    requiresAttachment: integer('requires_attachment', { mode: 'boolean' }).notNull().default(false),
    color: text('color').notNull().default('#7C3AED'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  },
  (table) => [uniqueIndex('leave_types_company_code_idx').on(table.companyId, table.code)],
);

export const leaveBalances = sqliteTable(
  'leave_balances',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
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
    initialDays: text('initial_days').notNull().default('21.00'),
    accumulatedDays: text('accumulated_days').notNull().default('0.00'),
    usedDays: text('used_days').notNull().default('0.00'),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
  },
  (table) => [uniqueIndex('leave_balances_emp_type_year_idx').on(table.employeeId, table.leaveTypeId, table.year)],
);

export const leaveRequests = sqliteTable('leave_requests', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  leaveTypeId: integer('leave_type_id')
    .references(() => leaveTypes.id, { onDelete: 'cascade' })
    .notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  totalDays: text('total_days').notNull(),
  reason: text('reason').notNull(),
  attachmentName: text('attachment_name'),
  status: text('status').notNull().default('PENDING'),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp_ms' }),
  reviewNotes: text('review_notes'),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const permissionRequests = sqliteTable('permission_requests', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  employeeId: integer('employee_id')
    .references(() => employees.id, { onDelete: 'cascade' })
    .notNull(),
  permissionDate: text('permission_date').notNull(),
  permissionType: text('permission_type').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: integer('reviewed_at', { mode: 'timestamp_ms' }),
  reviewNotes: text('review_notes'),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const holidays = sqliteTable('holidays', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id')
    .references(() => companies.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  nameAr: text('name_ar'),
  holidayDate: text('holiday_date').notNull(),
  holidayType: text('holiday_type').notNull().default('OFFICIAL'),
  departmentId: integer('department_id').references(() => departments.id, { onDelete: 'set null' }),
  isRecurring: integer('is_recurring', { mode: 'boolean' }).notNull().default(false),
  notes: text('notes'),
  isDemo: integer('is_demo', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const monthlyClosings = sqliteTable(
  'monthly_closings',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    companyId: integer('company_id')
      .references(() => companies.id, { onDelete: 'cascade' })
      .notNull(),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    status: text('status').notNull().default('CLOSED'),
    closedByUserId: integer('closed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    closedAt: integer('closed_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
    reopenedByUserId: integer('reopened_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    reopenedAt: integer('reopened_at', { mode: 'timestamp_ms' }),
    reopenReason: text('reopen_reason'),
    snapshotSummary: text('snapshot_summary', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    version: integer('version').notNull().default(1),
  },
  (table) => [uniqueIndex('monthly_closings_company_ym_ver_idx').on(table.companyId, table.year, table.month, table.version)],
);

export const notifications = sqliteTable('notifications', {
  id: integer('id').primaryKey({ autoIncrement: true }),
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
  isRead: integer('is_read', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
});

export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    companyId: integer('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorName: text('actor_name').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    oldValues: text('old_values', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    newValues: text('new_values', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    reason: text('reason'),
    ipAddress: text('ip_address'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).$defaultFn(() => new Date()).notNull(),
  },
  (table) => [index('audit_logs_company_created_idx').on(table.companyId, table.createdAt)],
);
