var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server.ts
import fs5 from "node:fs";
import http from "node:http";
import https from "node:https";
import path6 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";

// src/db/index.ts
import { AsyncLocalStorage } from "node:async_hooks";
import path2 from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { drizzle as drizzleSqlite } from "drizzle-orm/sqlite-proxy";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  attendanceEvents: () => attendanceEvents,
  attendanceRecords: () => attendanceRecords,
  auditLogs: () => auditLogs,
  companies: () => companies,
  companySettings: () => companySettings,
  departments: () => departments,
  employees: () => employees,
  holidays: () => holidays,
  leaveBalances: () => leaveBalances,
  leaveRequests: () => leaveRequests,
  leaveTypes: () => leaveTypes,
  monthlyClosings: () => monthlyClosings,
  notifications: () => notifications,
  permissionRequests: () => permissionRequests,
  positions: () => positions,
  shiftAssignments: () => shiftAssignments,
  shifts: () => shifts,
  systemConfig: () => systemConfig,
  users: () => users,
  weeklySchedules: () => weeklySchedules
});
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
  index
} from "drizzle-orm/pg-core";
var companies = pgTable("companies", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  nameAr: text("name_ar"),
  slug: text("slug").notNull().unique(),
  logoUrl: text("logo_url"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  timezone: text("timezone").notNull().default("Africa/Cairo"),
  subscriptionTier: text("subscription_tier").notNull().default("ENTERPRISE"),
  licenseKey: text("license_key"),
  licenseStatus: text("license_status").notNull().default("ACTIVE"),
  trialEndsAt: timestamp("trial_ends_at"),
  setupCompleted: boolean("setup_completed").notNull().default(false),
  isDemoData: boolean("is_demo_data").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var companySettings = pgTable("company_settings", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull().unique(),
  workingDays: jsonb("working_days").$type().notNull().default([0, 1, 2, 3, 4]),
  standardDailyHours: numeric("standard_daily_hours", { precision: 5, scale: 2 }).notNull().default("8.00"),
  defaultGraceMinutes: integer("default_grace_minutes").notNull().default(15),
  defaultBreakMinutes: integer("default_break_minutes").notNull().default(60),
  overtimeThresholdMinutes: integer("overtime_threshold_minutes").notNull().default(30),
  overtimeMultiplier: numeric("overtime_multiplier", { precision: 4, scale: 2 }).notNull().default("1.50"),
  maxMonthlyPermissionHours: integer("max_monthly_permission_hours").notNull().default(8),
  allowEarlyCheckinMinutes: integer("allow_early_checkin_minutes").notNull().default(120),
  autoMarkIncompleteAfterHours: integer("auto_mark_incomplete_after_hours").notNull().default(16),
  monthlyClosingDay: integer("monthly_closing_day").notNull().default(28),
  requireReasonForCorrection: boolean("require_reason_for_correction").notNull().default(true),
  kioskEnabled: boolean("kiosk_enabled").notNull().default(true),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var systemConfig = pgTable("system_config", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: jsonb("value").$type().notNull(),
  description: text("description"),
  updatedAt: timestamp("updated_at").defaultNow().notNull()
});
var departments = pgTable(
  "departments",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    code: text("code").notNull(),
    description: text("description"),
    customWorkingDays: jsonb("custom_working_days").$type(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("departments_company_code_idx").on(table.companyId, table.code)
  ]
);
var positions = pgTable("positions", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
  departmentId: integer("department_id").references(() => departments.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  titleAr: text("title_ar"),
  level: text("level"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var employees = pgTable(
  "employees",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
    employeeCode: text("employee_code").notNull(),
    fullName: text("full_name").notNull(),
    fullNameAr: text("full_name_ar"),
    phone: text("phone"),
    email: text("email"),
    departmentId: integer("department_id").references(() => departments.id, { onDelete: "set null" }),
    positionId: integer("position_id").references(() => positions.id, { onDelete: "set null" }),
    employmentType: text("employment_type").notNull().default("FULL_TIME"),
    hireDate: date("hire_date").notNull(),
    status: text("status").notNull().default("ACTIVE"),
    pinHash: text("pin_hash").notNull(),
    weeklyWorkingDays: jsonb("weekly_working_days").$type(),
    avatarUrl: text("avatar_url"),
    notes: text("notes"),
    isDemo: boolean("is_demo").notNull().default(false),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("employees_company_code_idx").on(table.companyId, table.employeeCode),
    index("employees_company_dept_idx").on(table.companyId, table.departmentId)
  ]
);
var users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull().default("EMPLOYEE"),
  passwordHash: text("password_hash"),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "set null" }),
  supervisorDepartmentId: integer("supervisor_department_id").references(() => departments.id, { onDelete: "set null" }),
  avatarUrl: text("avatar_url"),
  isActive: boolean("is_active").notNull().default(true),
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until"),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var shifts = pgTable("shifts", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
  name: text("name").notNull(),
  nameAr: text("name_ar"),
  shiftType: text("shift_type").notNull().default("FIXED"),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  isOvernight: boolean("is_overnight").notNull().default(false),
  breakMinutes: integer("break_minutes").notNull().default(60),
  graceMinutes: integer("grace_minutes").notNull().default(15),
  expectedHours: numeric("expected_hours", { precision: 5, scale: 2 }).notNull().default("8.00"),
  overtimeEnabled: boolean("overtime_enabled").notNull().default(true),
  overtimeStartAfterMinutes: integer("overtime_start_after_minutes").notNull().default(30),
  applicableDays: jsonb("applicable_days").$type().notNull().default([0, 1, 2, 3, 4]),
  color: text("color").notNull().default("#2563EB"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var shiftAssignments = pgTable(
  "shift_assignments",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
    employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
    shiftId: integer("shift_id").references(() => shifts.id, { onDelete: "cascade" }).notNull(),
    effectiveFrom: date("effective_from").notNull(),
    effectiveTo: date("effective_to"),
    isTemporary: boolean("is_temporary").notNull().default(false),
    assignedByUserId: integer("assigned_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => [
    index("shift_assignments_emp_date_idx").on(table.employeeId, table.effectiveFrom)
  ]
);
var weeklySchedules = pgTable(
  "weekly_schedules",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
    employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
    dayOfWeek: integer("day_of_week").notNull(),
    isWorkingDay: boolean("is_working_day").notNull().default(true),
    customStartTime: text("custom_start_time"),
    customEndTime: text("custom_end_time"),
    shiftId: integer("shift_id").references(() => shifts.id, { onDelete: "set null" })
  },
  (table) => [
    uniqueIndex("weekly_schedules_emp_day_idx").on(table.employeeId, table.dayOfWeek)
  ]
);
var attendanceRecords = pgTable(
  "attendance_records",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
    employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
    workDate: date("work_date").notNull(),
    shiftId: integer("shift_id").references(() => shifts.id, { onDelete: "set null" }),
    checkInAt: timestamp("check_in_at"),
    checkOutAt: timestamp("check_out_at"),
    status: text("status").notNull().default("PRESENT"),
    workedMinutes: integer("worked_minutes").notNull().default(0),
    regularMinutes: integer("regular_minutes").notNull().default(0),
    lateMinutes: integer("late_minutes").notNull().default(0),
    earlyLeaveMinutes: integer("early_leave_minutes").notNull().default(0),
    overtimeMinutes: integer("overtime_minutes").notNull().default(0),
    breakMinutes: integer("break_minutes").notNull().default(0),
    isManualOverride: boolean("is_manual_override").notNull().default(false),
    syncSource: text("sync_source").notNull().default("ONLINE"),
    clientTxId: text("client_tx_id"),
    notes: text("notes"),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("attendance_company_emp_date_idx").on(table.companyId, table.employeeId, table.workDate),
    index("attendance_company_date_idx").on(table.companyId, table.workDate)
  ]
);
var attendanceEvents = pgTable("attendance_events", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
  attendanceRecordId: integer("attendance_record_id").references(() => attendanceRecords.id, { onDelete: "cascade" }),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
  eventType: text("event_type").notNull(),
  eventTime: timestamp("event_time").defaultNow().notNull(),
  originalValue: jsonb("original_value").$type(),
  updatedValue: jsonb("updated_value").$type(),
  reason: text("reason"),
  actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  deviceInfo: text("device_info"),
  clientTxId: text("client_tx_id").unique(),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var leaveTypes = pgTable(
  "leave_types",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    defaultAnnualDays: integer("default_annual_days").notNull().default(21),
    isPaid: boolean("is_paid").notNull().default(true),
    requiresAttachment: boolean("requires_attachment").notNull().default(false),
    color: text("color").notNull().default("#7C3AED"),
    isActive: boolean("is_active").notNull().default(true)
  },
  (table) => [
    uniqueIndex("leave_types_company_code_idx").on(table.companyId, table.code)
  ]
);
var leaveBalances = pgTable(
  "leave_balances",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
    employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
    leaveTypeId: integer("leave_type_id").references(() => leaveTypes.id, { onDelete: "cascade" }).notNull(),
    year: integer("year").notNull(),
    initialDays: numeric("initial_days", { precision: 5, scale: 2 }).notNull().default("21.00"),
    accumulatedDays: numeric("accumulated_days", { precision: 5, scale: 2 }).notNull().default("0.00"),
    usedDays: numeric("used_days", { precision: 5, scale: 2 }).notNull().default("0.00"),
    updatedAt: timestamp("updated_at").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("leave_balances_emp_type_year_idx").on(table.employeeId, table.leaveTypeId, table.year)
  ]
);
var leaveRequests = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
  leaveTypeId: integer("leave_type_id").references(() => leaveTypes.id, { onDelete: "cascade" }).notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  totalDays: numeric("total_days", { precision: 5, scale: 2 }).notNull(),
  reason: text("reason").notNull(),
  attachmentName: text("attachment_name"),
  status: text("status").notNull().default("PENDING"),
  reviewedByUserId: integer("reviewed_by_user_id").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at"),
  reviewNotes: text("review_notes"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var permissionRequests = pgTable("permission_requests", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }).notNull(),
  permissionDate: date("permission_date").notNull(),
  permissionType: text("permission_type").notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("PENDING"),
  reviewedByUserId: integer("reviewed_by_user_id").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at"),
  reviewNotes: text("review_notes"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var holidays = pgTable("holidays", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
  name: text("name").notNull(),
  nameAr: text("name_ar"),
  holidayDate: date("holiday_date").notNull(),
  holidayType: text("holiday_type").notNull().default("OFFICIAL"),
  departmentId: integer("department_id").references(() => departments.id, { onDelete: "set null" }),
  isRecurring: boolean("is_recurring").notNull().default(false),
  notes: text("notes"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var monthlyClosings = pgTable(
  "monthly_closings",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    status: text("status").notNull().default("CLOSED"),
    closedByUserId: integer("closed_by_user_id").references(() => users.id, { onDelete: "set null" }),
    closedAt: timestamp("closed_at").defaultNow().notNull(),
    reopenedByUserId: integer("reopened_by_user_id").references(() => users.id, { onDelete: "set null" }),
    reopenedAt: timestamp("reopened_at"),
    reopenReason: text("reopen_reason"),
    snapshotSummary: jsonb("snapshot_summary").$type(),
    version: integer("version").notNull().default(1)
  },
  (table) => [
    uniqueIndex("monthly_closings_company_ym_ver_idx").on(table.companyId, table.year, table.month, table.version)
  ]
);
var notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }).notNull(),
  targetUserId: integer("target_user_id").references(() => users.id, { onDelete: "cascade" }),
  targetRole: text("target_role"),
  title: text("title").notNull(),
  titleAr: text("title_ar"),
  message: text("message").notNull(),
  messageAr: text("message_ar"),
  category: text("category").notNull().default("SYSTEM"),
  referenceType: text("reference_type"),
  referenceId: integer("reference_id"),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull()
});
var auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    companyId: integer("company_id").references(() => companies.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    oldValues: jsonb("old_values").$type(),
    newValues: jsonb("new_values").$type(),
    reason: text("reason"),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at").defaultNow().notNull()
  },
  (table) => [
    index("audit_logs_company_created_idx").on(table.companyId, table.createdAt)
  ]
);

// src/db/sqliteSchema.ts
var sqliteSchema_exports = {};
__export(sqliteSchema_exports, {
  attendanceEvents: () => attendanceEvents2,
  attendanceRecords: () => attendanceRecords2,
  auditLogs: () => auditLogs2,
  companies: () => companies2,
  companySettings: () => companySettings2,
  departments: () => departments2,
  employees: () => employees2,
  holidays: () => holidays2,
  leaveBalances: () => leaveBalances2,
  leaveRequests: () => leaveRequests2,
  leaveTypes: () => leaveTypes2,
  monthlyClosings: () => monthlyClosings2,
  notifications: () => notifications2,
  permissionRequests: () => permissionRequests2,
  positions: () => positions2,
  shiftAssignments: () => shiftAssignments2,
  shifts: () => shifts2,
  systemConfig: () => systemConfig2,
  users: () => users2,
  weeklySchedules: () => weeklySchedules2
});
import { integer as integer2, sqliteTable, text as text2, uniqueIndex as uniqueIndex2, index as index2 } from "drizzle-orm/sqlite-core";
var companies2 = sqliteTable("companies", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  name: text2("name").notNull(),
  nameAr: text2("name_ar"),
  slug: text2("slug").notNull().unique(),
  logoUrl: text2("logo_url"),
  address: text2("address"),
  phone: text2("phone"),
  email: text2("email"),
  timezone: text2("timezone").notNull().default("Africa/Cairo"),
  subscriptionTier: text2("subscription_tier").notNull().default("ENTERPRISE"),
  licenseKey: text2("license_key"),
  licenseStatus: text2("license_status").notNull().default("ACTIVE"),
  trialEndsAt: integer2("trial_ends_at", { mode: "timestamp_ms" }),
  setupCompleted: integer2("setup_completed", { mode: "boolean" }).notNull().default(false),
  isDemoData: integer2("is_demo_data", { mode: "boolean" }).notNull().default(false),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var companySettings2 = sqliteTable("company_settings", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull().unique(),
  workingDays: text2("working_days", { mode: "json" }).$type().notNull().$defaultFn(() => [0, 1, 2, 3, 4]),
  standardDailyHours: text2("standard_daily_hours").notNull().default("8.00"),
  defaultGraceMinutes: integer2("default_grace_minutes").notNull().default(15),
  defaultBreakMinutes: integer2("default_break_minutes").notNull().default(60),
  overtimeThresholdMinutes: integer2("overtime_threshold_minutes").notNull().default(30),
  overtimeMultiplier: text2("overtime_multiplier").notNull().default("1.50"),
  maxMonthlyPermissionHours: integer2("max_monthly_permission_hours").notNull().default(8),
  allowEarlyCheckinMinutes: integer2("allow_early_checkin_minutes").notNull().default(120),
  autoMarkIncompleteAfterHours: integer2("auto_mark_incomplete_after_hours").notNull().default(16),
  monthlyClosingDay: integer2("monthly_closing_day").notNull().default(28),
  requireReasonForCorrection: integer2("require_reason_for_correction", { mode: "boolean" }).notNull().default(true),
  kioskEnabled: integer2("kiosk_enabled", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer2("updated_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var systemConfig2 = sqliteTable("system_config", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  key: text2("key").notNull().unique(),
  value: text2("value", { mode: "json" }).$type().notNull(),
  description: text2("description"),
  updatedAt: integer2("updated_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var departments2 = sqliteTable(
  "departments",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
    name: text2("name").notNull(),
    nameAr: text2("name_ar"),
    code: text2("code").notNull(),
    description: text2("description"),
    customWorkingDays: text2("custom_working_days", { mode: "json" }).$type(),
    isDemo: integer2("is_demo", { mode: "boolean" }).notNull().default(false),
    createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
  },
  (table) => [uniqueIndex2("departments_company_code_idx").on(table.companyId, table.code)]
);
var positions2 = sqliteTable("positions", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
  departmentId: integer2("department_id").references(() => departments2.id, { onDelete: "set null" }),
  title: text2("title").notNull(),
  titleAr: text2("title_ar"),
  level: text2("level"),
  isDemo: integer2("is_demo", { mode: "boolean" }).notNull().default(false),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var employees2 = sqliteTable(
  "employees",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
    employeeCode: text2("employee_code").notNull(),
    fullName: text2("full_name").notNull(),
    fullNameAr: text2("full_name_ar"),
    phone: text2("phone"),
    email: text2("email"),
    departmentId: integer2("department_id").references(() => departments2.id, { onDelete: "set null" }),
    positionId: integer2("position_id").references(() => positions2.id, { onDelete: "set null" }),
    employmentType: text2("employment_type").notNull().default("FULL_TIME"),
    hireDate: text2("hire_date").notNull(),
    status: text2("status").notNull().default("ACTIVE"),
    pinHash: text2("pin_hash").notNull(),
    weeklyWorkingDays: text2("weekly_working_days", { mode: "json" }).$type(),
    avatarUrl: text2("avatar_url"),
    notes: text2("notes"),
    isDemo: integer2("is_demo", { mode: "boolean" }).notNull().default(false),
    archivedAt: integer2("archived_at", { mode: "timestamp_ms" }),
    createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull(),
    updatedAt: integer2("updated_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
  },
  (table) => [
    uniqueIndex2("employees_company_code_idx").on(table.companyId, table.employeeCode),
    index2("employees_company_dept_idx").on(table.companyId, table.departmentId)
  ]
);
var users2 = sqliteTable("users", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  uid: text2("uid").notNull().unique(),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }),
  email: text2("email").notNull(),
  displayName: text2("display_name").notNull(),
  role: text2("role").notNull().default("EMPLOYEE"),
  passwordHash: text2("password_hash"),
  employeeId: integer2("employee_id").references(() => employees2.id, { onDelete: "set null" }),
  supervisorDepartmentId: integer2("supervisor_department_id").references(() => departments2.id, { onDelete: "set null" }),
  avatarUrl: text2("avatar_url"),
  isActive: integer2("is_active", { mode: "boolean" }).notNull().default(true),
  failedLoginAttempts: integer2("failed_login_attempts").notNull().default(0),
  lockedUntil: integer2("locked_until", { mode: "timestamp_ms" }),
  lastLoginAt: integer2("last_login_at", { mode: "timestamp_ms" }),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var shifts2 = sqliteTable("shifts", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
  name: text2("name").notNull(),
  nameAr: text2("name_ar"),
  shiftType: text2("shift_type").notNull().default("FIXED"),
  startTime: text2("start_time").notNull(),
  endTime: text2("end_time").notNull(),
  isOvernight: integer2("is_overnight", { mode: "boolean" }).notNull().default(false),
  breakMinutes: integer2("break_minutes").notNull().default(60),
  graceMinutes: integer2("grace_minutes").notNull().default(15),
  expectedHours: text2("expected_hours").notNull().default("8.00"),
  overtimeEnabled: integer2("overtime_enabled", { mode: "boolean" }).notNull().default(true),
  overtimeStartAfterMinutes: integer2("overtime_start_after_minutes").notNull().default(30),
  applicableDays: text2("applicable_days", { mode: "json" }).$type().notNull().$defaultFn(() => [0, 1, 2, 3, 4]),
  color: text2("color").notNull().default("#2563EB"),
  isDemo: integer2("is_demo", { mode: "boolean" }).notNull().default(false),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var shiftAssignments2 = sqliteTable(
  "shift_assignments",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
    employeeId: integer2("employee_id").references(() => employees2.id, { onDelete: "cascade" }).notNull(),
    shiftId: integer2("shift_id").references(() => shifts2.id, { onDelete: "cascade" }).notNull(),
    effectiveFrom: text2("effective_from").notNull(),
    effectiveTo: text2("effective_to"),
    isTemporary: integer2("is_temporary", { mode: "boolean" }).notNull().default(false),
    assignedByUserId: integer2("assigned_by_user_id").references(() => users2.id, { onDelete: "set null" }),
    createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
  },
  (table) => [index2("shift_assignments_emp_date_idx").on(table.employeeId, table.effectiveFrom)]
);
var weeklySchedules2 = sqliteTable(
  "weekly_schedules",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
    employeeId: integer2("employee_id").references(() => employees2.id, { onDelete: "cascade" }).notNull(),
    dayOfWeek: integer2("day_of_week").notNull(),
    isWorkingDay: integer2("is_working_day", { mode: "boolean" }).notNull().default(true),
    customStartTime: text2("custom_start_time"),
    customEndTime: text2("custom_end_time"),
    shiftId: integer2("shift_id").references(() => shifts2.id, { onDelete: "set null" })
  },
  (table) => [uniqueIndex2("weekly_schedules_emp_day_idx").on(table.employeeId, table.dayOfWeek)]
);
var attendanceRecords2 = sqliteTable(
  "attendance_records",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
    employeeId: integer2("employee_id").references(() => employees2.id, { onDelete: "cascade" }).notNull(),
    workDate: text2("work_date").notNull(),
    shiftId: integer2("shift_id").references(() => shifts2.id, { onDelete: "set null" }),
    checkInAt: integer2("check_in_at", { mode: "timestamp_ms" }),
    checkOutAt: integer2("check_out_at", { mode: "timestamp_ms" }),
    status: text2("status").notNull().default("PRESENT"),
    workedMinutes: integer2("worked_minutes").notNull().default(0),
    regularMinutes: integer2("regular_minutes").notNull().default(0),
    lateMinutes: integer2("late_minutes").notNull().default(0),
    earlyLeaveMinutes: integer2("early_leave_minutes").notNull().default(0),
    overtimeMinutes: integer2("overtime_minutes").notNull().default(0),
    breakMinutes: integer2("break_minutes").notNull().default(0),
    isManualOverride: integer2("is_manual_override", { mode: "boolean" }).notNull().default(false),
    syncSource: text2("sync_source").notNull().default("ONLINE"),
    clientTxId: text2("client_tx_id"),
    notes: text2("notes"),
    isDemo: integer2("is_demo", { mode: "boolean" }).notNull().default(false),
    createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull(),
    updatedAt: integer2("updated_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
  },
  (table) => [
    uniqueIndex2("attendance_company_emp_date_idx").on(table.companyId, table.employeeId, table.workDate),
    index2("attendance_company_date_idx").on(table.companyId, table.workDate)
  ]
);
var attendanceEvents2 = sqliteTable("attendance_events", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
  attendanceRecordId: integer2("attendance_record_id").references(() => attendanceRecords2.id, { onDelete: "cascade" }),
  employeeId: integer2("employee_id").references(() => employees2.id, { onDelete: "cascade" }).notNull(),
  eventType: text2("event_type").notNull(),
  eventTime: integer2("event_time", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull(),
  originalValue: text2("original_value", { mode: "json" }).$type(),
  updatedValue: text2("updated_value", { mode: "json" }).$type(),
  reason: text2("reason"),
  actorUserId: integer2("actor_user_id").references(() => users2.id, { onDelete: "set null" }),
  deviceInfo: text2("device_info"),
  clientTxId: text2("client_tx_id").unique(),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var leaveTypes2 = sqliteTable(
  "leave_types",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
    code: text2("code").notNull(),
    name: text2("name").notNull(),
    nameAr: text2("name_ar"),
    defaultAnnualDays: integer2("default_annual_days").notNull().default(21),
    isPaid: integer2("is_paid", { mode: "boolean" }).notNull().default(true),
    requiresAttachment: integer2("requires_attachment", { mode: "boolean" }).notNull().default(false),
    color: text2("color").notNull().default("#7C3AED"),
    isActive: integer2("is_active", { mode: "boolean" }).notNull().default(true)
  },
  (table) => [uniqueIndex2("leave_types_company_code_idx").on(table.companyId, table.code)]
);
var leaveBalances2 = sqliteTable(
  "leave_balances",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
    employeeId: integer2("employee_id").references(() => employees2.id, { onDelete: "cascade" }).notNull(),
    leaveTypeId: integer2("leave_type_id").references(() => leaveTypes2.id, { onDelete: "cascade" }).notNull(),
    year: integer2("year").notNull(),
    initialDays: text2("initial_days").notNull().default("21.00"),
    accumulatedDays: text2("accumulated_days").notNull().default("0.00"),
    usedDays: text2("used_days").notNull().default("0.00"),
    updatedAt: integer2("updated_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
  },
  (table) => [uniqueIndex2("leave_balances_emp_type_year_idx").on(table.employeeId, table.leaveTypeId, table.year)]
);
var leaveRequests2 = sqliteTable("leave_requests", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
  employeeId: integer2("employee_id").references(() => employees2.id, { onDelete: "cascade" }).notNull(),
  leaveTypeId: integer2("leave_type_id").references(() => leaveTypes2.id, { onDelete: "cascade" }).notNull(),
  startDate: text2("start_date").notNull(),
  endDate: text2("end_date").notNull(),
  totalDays: text2("total_days").notNull(),
  reason: text2("reason").notNull(),
  attachmentName: text2("attachment_name"),
  status: text2("status").notNull().default("PENDING"),
  reviewedByUserId: integer2("reviewed_by_user_id").references(() => users2.id, { onDelete: "set null" }),
  reviewedAt: integer2("reviewed_at", { mode: "timestamp_ms" }),
  reviewNotes: text2("review_notes"),
  isDemo: integer2("is_demo", { mode: "boolean" }).notNull().default(false),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var permissionRequests2 = sqliteTable("permission_requests", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
  employeeId: integer2("employee_id").references(() => employees2.id, { onDelete: "cascade" }).notNull(),
  permissionDate: text2("permission_date").notNull(),
  permissionType: text2("permission_type").notNull(),
  startTime: text2("start_time").notNull(),
  endTime: text2("end_time").notNull(),
  durationMinutes: integer2("duration_minutes").notNull(),
  reason: text2("reason").notNull(),
  status: text2("status").notNull().default("PENDING"),
  reviewedByUserId: integer2("reviewed_by_user_id").references(() => users2.id, { onDelete: "set null" }),
  reviewedAt: integer2("reviewed_at", { mode: "timestamp_ms" }),
  reviewNotes: text2("review_notes"),
  isDemo: integer2("is_demo", { mode: "boolean" }).notNull().default(false),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var holidays2 = sqliteTable("holidays", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
  name: text2("name").notNull(),
  nameAr: text2("name_ar"),
  holidayDate: text2("holiday_date").notNull(),
  holidayType: text2("holiday_type").notNull().default("OFFICIAL"),
  departmentId: integer2("department_id").references(() => departments2.id, { onDelete: "set null" }),
  isRecurring: integer2("is_recurring", { mode: "boolean" }).notNull().default(false),
  notes: text2("notes"),
  isDemo: integer2("is_demo", { mode: "boolean" }).notNull().default(false),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var monthlyClosings2 = sqliteTable(
  "monthly_closings",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
    year: integer2("year").notNull(),
    month: integer2("month").notNull(),
    status: text2("status").notNull().default("CLOSED"),
    closedByUserId: integer2("closed_by_user_id").references(() => users2.id, { onDelete: "set null" }),
    closedAt: integer2("closed_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull(),
    reopenedByUserId: integer2("reopened_by_user_id").references(() => users2.id, { onDelete: "set null" }),
    reopenedAt: integer2("reopened_at", { mode: "timestamp_ms" }),
    reopenReason: text2("reopen_reason"),
    snapshotSummary: text2("snapshot_summary", { mode: "json" }).$type(),
    version: integer2("version").notNull().default(1)
  },
  (table) => [uniqueIndex2("monthly_closings_company_ym_ver_idx").on(table.companyId, table.year, table.month, table.version)]
);
var notifications2 = sqliteTable("notifications", {
  id: integer2("id").primaryKey({ autoIncrement: true }),
  companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }).notNull(),
  targetUserId: integer2("target_user_id").references(() => users2.id, { onDelete: "cascade" }),
  targetRole: text2("target_role"),
  title: text2("title").notNull(),
  titleAr: text2("title_ar"),
  message: text2("message").notNull(),
  messageAr: text2("message_ar"),
  category: text2("category").notNull().default("SYSTEM"),
  referenceType: text2("reference_type"),
  referenceId: integer2("reference_id"),
  isRead: integer2("is_read", { mode: "boolean" }).notNull().default(false),
  createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
});
var auditLogs2 = sqliteTable(
  "audit_logs",
  {
    id: integer2("id").primaryKey({ autoIncrement: true }),
    companyId: integer2("company_id").references(() => companies2.id, { onDelete: "cascade" }),
    actorUserId: integer2("actor_user_id").references(() => users2.id, { onDelete: "set null" }),
    actorName: text2("actor_name").notNull(),
    action: text2("action").notNull(),
    entityType: text2("entity_type").notNull(),
    entityId: text2("entity_id").notNull(),
    oldValues: text2("old_values", { mode: "json" }).$type(),
    newValues: text2("new_values", { mode: "json" }).$type(),
    reason: text2("reason"),
    ipAddress: text2("ip_address"),
    createdAt: integer2("created_at", { mode: "timestamp_ms" }).$defaultFn(() => /* @__PURE__ */ new Date()).notNull()
  },
  (table) => [index2("audit_logs_company_created_idx").on(table.companyId, table.createdAt)]
);

// src/db/sqliteInit.ts
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
function initStandaloneSqliteDb(dbPath) {
  if (dbPath !== ":memory:") {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec("PRAGMA foreign_keys = ON;");
  if (dbPath !== ":memory:") {
    sqlite.exec("PRAGMA journal_mode = WAL;");
  }
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS companies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_ar TEXT,
      slug TEXT NOT NULL UNIQUE,
      logo_url TEXT,
      address TEXT,
      phone TEXT,
      email TEXT,
      timezone TEXT NOT NULL DEFAULT 'Africa/Cairo',
      subscription_tier TEXT NOT NULL DEFAULT 'ENTERPRISE',
      license_key TEXT,
      license_status TEXT NOT NULL DEFAULT 'ACTIVE',
      trial_ends_at INTEGER,
      setup_completed INTEGER NOT NULL DEFAULT 0,
      is_demo_data INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
      working_days TEXT NOT NULL DEFAULT '[0,1,2,3,4]',
      standard_daily_hours TEXT NOT NULL DEFAULT '8.00',
      default_grace_minutes INTEGER NOT NULL DEFAULT 15,
      default_break_minutes INTEGER NOT NULL DEFAULT 60,
      overtime_threshold_minutes INTEGER NOT NULL DEFAULT 30,
      overtime_multiplier TEXT NOT NULL DEFAULT '1.50',
      max_monthly_permission_hours INTEGER NOT NULL DEFAULT 8,
      allow_early_checkin_minutes INTEGER NOT NULL DEFAULT 120,
      auto_mark_incomplete_after_hours INTEGER NOT NULL DEFAULT 16,
      monthly_closing_day INTEGER NOT NULL DEFAULT 28,
      require_reason_for_correction INTEGER NOT NULL DEFAULT 1,
      kiosk_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS system_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      value TEXT NOT NULL,
      description TEXT,
      updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      name_ar TEXT,
      code TEXT NOT NULL,
      description TEXT,
      custom_working_days TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS departments_company_code_idx ON departments(company_id, code);

    CREATE TABLE IF NOT EXISTS positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      title_ar TEXT,
      level TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      employee_code TEXT NOT NULL,
      full_name TEXT NOT NULL,
      full_name_ar TEXT,
      phone TEXT,
      email TEXT,
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      position_id INTEGER REFERENCES positions(id) ON DELETE SET NULL,
      employment_type TEXT NOT NULL DEFAULT 'FULL_TIME',
      hire_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      pin_hash TEXT NOT NULL,
      weekly_working_days TEXT,
      avatar_url TEXT,
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      archived_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS employees_company_code_idx ON employees(company_id, employee_code);
    CREATE INDEX IF NOT EXISTS employees_company_dept_idx ON employees(company_id, department_id);

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uid TEXT NOT NULL UNIQUE,
      company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'EMPLOYEE',
      password_hash TEXT,
      employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      supervisor_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      avatar_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER,
      last_login_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      name_ar TEXT,
      shift_type TEXT NOT NULL DEFAULT 'FIXED',
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      is_overnight INTEGER NOT NULL DEFAULT 0,
      break_minutes INTEGER NOT NULL DEFAULT 60,
      grace_minutes INTEGER NOT NULL DEFAULT 15,
      expected_hours TEXT NOT NULL DEFAULT '8.00',
      overtime_enabled INTEGER NOT NULL DEFAULT 1,
      overtime_start_after_minutes INTEGER NOT NULL DEFAULT 30,
      applicable_days TEXT NOT NULL DEFAULT '[0,1,2,3,4]',
      color TEXT NOT NULL DEFAULT '#2563EB',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS shift_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      shift_id INTEGER NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
      effective_from TEXT NOT NULL,
      effective_to TEXT,
      is_temporary INTEGER NOT NULL DEFAULT 0,
      assigned_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );
    CREATE INDEX IF NOT EXISTS shift_assignments_emp_date_idx ON shift_assignments(employee_id, effective_from);

    CREATE TABLE IF NOT EXISTS weekly_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      day_of_week INTEGER NOT NULL,
      is_working_day INTEGER NOT NULL DEFAULT 1,
      custom_start_time TEXT,
      custom_end_time TEXT,
      shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS weekly_schedules_emp_day_idx ON weekly_schedules(employee_id, day_of_week);

    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      work_date TEXT NOT NULL,
      shift_id INTEGER REFERENCES shifts(id) ON DELETE SET NULL,
      check_in_at INTEGER,
      check_out_at INTEGER,
      status TEXT NOT NULL DEFAULT 'PRESENT',
      worked_minutes INTEGER NOT NULL DEFAULT 0,
      regular_minutes INTEGER NOT NULL DEFAULT 0,
      late_minutes INTEGER NOT NULL DEFAULT 0,
      early_leave_minutes INTEGER NOT NULL DEFAULT 0,
      overtime_minutes INTEGER NOT NULL DEFAULT 0,
      break_minutes INTEGER NOT NULL DEFAULT 0,
      is_manual_override INTEGER NOT NULL DEFAULT 0,
      sync_source TEXT NOT NULL DEFAULT 'ONLINE',
      client_tx_id TEXT,
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS attendance_company_emp_date_idx ON attendance_records(company_id, employee_id, work_date);
    CREATE INDEX IF NOT EXISTS attendance_company_date_idx ON attendance_records(company_id, work_date);

    CREATE TABLE IF NOT EXISTS attendance_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      attendance_record_id INTEGER REFERENCES attendance_records(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      event_time INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      original_value TEXT,
      updated_value TEXT,
      reason TEXT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      device_info TEXT,
      client_tx_id TEXT UNIQUE,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS leave_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      name_ar TEXT,
      default_annual_days INTEGER NOT NULL DEFAULT 21,
      is_paid INTEGER NOT NULL DEFAULT 1,
      requires_attachment INTEGER NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#7C3AED',
      is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE UNIQUE INDEX IF NOT EXISTS leave_types_company_code_idx ON leave_types(company_id, code);

    CREATE TABLE IF NOT EXISTS leave_balances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      leave_type_id INTEGER NOT NULL REFERENCES leave_types(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      initial_days TEXT NOT NULL DEFAULT '21.00',
      accumulated_days TEXT NOT NULL DEFAULT '0.00',
      used_days TEXT NOT NULL DEFAULT '0.00',
      updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS leave_balances_emp_type_year_idx ON leave_balances(employee_id, leave_type_id, year);

    CREATE TABLE IF NOT EXISTS leave_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      leave_type_id INTEGER NOT NULL REFERENCES leave_types(id) ON DELETE CASCADE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      total_days TEXT NOT NULL,
      reason TEXT NOT NULL,
      attachment_name TEXT,
      status TEXT NOT NULL DEFAULT 'PENDING',
      reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at INTEGER,
      review_notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS permission_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      permission_date TEXT NOT NULL,
      permission_type TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at INTEGER,
      review_notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      name_ar TEXT,
      holiday_date TEXT NOT NULL,
      holiday_type TEXT NOT NULL DEFAULT 'OFFICIAL',
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      is_recurring INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS monthly_closings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'CLOSED',
      closed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      closed_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      reopened_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reopened_at INTEGER,
      reopen_reason TEXT,
      snapshot_summary TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );
    CREATE UNIQUE INDEX IF NOT EXISTS monthly_closings_company_ym_ver_idx ON monthly_closings(company_id, year, month, version);

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      target_role TEXT,
      title TEXT NOT NULL,
      title_ar TEXT,
      message TEXT NOT NULL,
      message_ar TEXT,
      category TEXT NOT NULL DEFAULT 'SYSTEM',
      reference_type TEXT,
      reference_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      old_values TEXT,
      new_values TEXT,
      reason TEXT,
      ip_address TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );
    CREATE INDEX IF NOT EXISTS audit_logs_company_created_idx ON audit_logs(company_id, created_at);
  `);
  return sqlite;
}

// src/db/tables.ts
var isSqliteMode = process.env["DB_MODE"] === "sqlite" || !process.env["SQL_HOST"];
var activeSchema = isSqliteMode ? sqliteSchema_exports : schema_exports;
var {
  companies: companies3,
  companySettings: companySettings3,
  systemConfig: systemConfig3,
  departments: departments3,
  positions: positions3,
  employees: employees3,
  users: users3,
  shifts: shifts3,
  shiftAssignments: shiftAssignments3,
  weeklySchedules: weeklySchedules3,
  attendanceRecords: attendanceRecords3,
  attendanceEvents: attendanceEvents3,
  leaveTypes: leaveTypes3,
  leaveBalances: leaveBalances3,
  leaveRequests: leaveRequests3,
  permissionRequests: permissionRequests3,
  holidays: holidays3,
  monthlyClosings: monthlyClosings3,
  notifications: notifications3,
  auditLogs: auditLogs3
} = activeSchema;

// src/db/index.ts
var pgTxStorage = new AsyncLocalStorage();
function getSqliteFilePath() {
  return process.env["SQLITE_DB_PATH"] || path2.resolve(process.cwd(), "data", "vivamus-attendance.db");
}
function getSqliteInstance() {
  return global._sqliteInstance;
}
var createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env["SQL_HOST"],
      port: process.env["SQL_PORT"] ? Number(process.env["SQL_PORT"]) : 5432,
      user: process.env["SQL_USER"],
      password: process.env["SQL_PASSWORD"],
      database: process.env["SQL_DB_NAME"],
      max: 15,
      connectionTimeoutMillis: 15e3
    });
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
function createTxAwarePoolClient(realPool) {
  return new Proxy(realPool, {
    get(target, prop, receiver) {
      if (prop === "query") {
        return (...args) => {
          const activeClient = pgTxStorage.getStore();
          if (activeClient) {
            return activeClient.query(...args);
          }
          return target.query(...args);
        };
      }
      return Reflect.get(target, prop, receiver);
    }
  });
}
function createSqliteDatabase() {
  const dbPath = getSqliteFilePath();
  if (!global._sqliteInstance) {
    global._sqliteInstance = initStandaloneSqliteDb(dbPath);
  }
  return drizzleSqlite(
    async (sql, params, method) => {
      const normalized = params.map((p) => {
        if (p instanceof Date) return p.getTime();
        if (typeof p === "boolean") return p ? 1 : 0;
        if (p === void 0) return null;
        return p;
      });
      const activeSqlite = global._sqliteInstance ?? (global._sqliteInstance = initStandaloneSqliteDb(dbPath));
      const stmt = activeSqlite.prepare(sql);
      if (method === "run") {
        stmt.run(...normalized);
        return { rows: [] };
      }
      if (method === "get") {
        const row = stmt.get(...normalized);
        if (!row) return { rows: [] };
        const cols2 = stmt.columns().map((c) => c.name);
        return { rows: [cols2.map((name) => row[name])] };
      }
      const rows = stmt.all(...normalized);
      const cols = stmt.columns().map((c) => c.name);
      return {
        rows: rows.map((row) => cols.map((name) => row[name]))
      };
    },
    { schema: sqliteSchema_exports }
  );
}
var pool = isSqliteMode ? null : createPool();
var db = isSqliteMode ? createSqliteDatabase() : drizzle(createTxAwarePoolClient(pool), { schema: schema_exports });
var sqliteTxChain = Promise.resolve();
async function runInDbTransaction(fn) {
  if (!isSqliteMode && pool) {
    const existingClient = pgTxStorage.getStore();
    if (existingClient) {
      return await fn();
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await pgTxStorage.run(client, fn);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch {
      }
      throw err;
    } finally {
      client.release();
    }
  }
  if (!global._sqliteInstance) {
    return await fn();
  }
  const sqlite = global._sqliteInstance;
  const run = async () => {
    sqlite.exec("BEGIN IMMEDIATE;");
    try {
      const result = await fn();
      sqlite.exec("COMMIT;");
      return result;
    } catch (err) {
      try {
        sqlite.exec("ROLLBACK;");
      } catch {
      }
      throw err;
    }
  };
  const next = sqliteTxChain.then(run, run);
  sqliteTxChain = next.catch(() => void 0);
  return await next;
}
async function closeDatabaseConnections() {
  if (global._postgresPool) {
    await global._postgresPool.end();
    global._postgresPool = void 0;
  }
  if (global._sqliteInstance) {
    try {
      global._sqliteInstance.close();
    } catch {
    }
    global._sqliteInstance = void 0;
  }
}

// src/middleware/auth.ts
import { and, eq as eq2 } from "drizzle-orm";

// src/lib/firebase-admin.ts
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "thermal-empire-x3x0l",
  appId: "1:69064231489:web:be4f31b7565d14038254c0",
  apiKey: "AIzaSyAcI8RAM1l_UWW2bChxneCMh7sHJL9yaBA",
  authDomain: "thermal-empire-x3x0l.firebaseapp.com",
  storageBucket: "thermal-empire-x3x0l.firebasestorage.app",
  messagingSenderId: "69064231489",
  measurementId: "",
  oAuthClientId: "69064231489-qovp4uepfr4q7poe5gljud87t0svfmnc.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/lib/firebase-admin.ts
var adminApp = getApps().length ? getApp() : initializeApp({
  projectId: firebase_applet_config_default.projectId
});
var adminAuth = getAuth(adminApp);

// src/server/audit.ts
async function recordAudit(params) {
  try {
    await db.insert(auditLogs3).values({
      companyId: params.companyId,
      actorUserId: params.actorUserId,
      actorName: params.actorName,
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId),
      oldValues: params.oldValues ?? null,
      newValues: params.newValues ?? null,
      reason: params.reason ?? null,
      ipAddress: params.ipAddress ?? null
    });
  } catch (err) {
    console.error("Audit log write failed:", err);
  }
}
async function createNotification(params) {
  try {
    await db.insert(notifications3).values({
      companyId: params.companyId,
      targetUserId: params.targetUserId ?? null,
      targetRole: params.targetRole ?? null,
      title: params.title,
      titleAr: params.titleAr ?? params.title,
      message: params.message,
      messageAr: params.messageAr ?? params.message,
      category: params.category,
      referenceType: params.referenceType ?? null,
      referenceId: params.referenceId ?? null
    });
  } catch (err) {
    console.error("Notification insert failed:", err);
  }
}

// src/server/security.ts
import crypto from "node:crypto";
import fs2 from "node:fs";
import path3 from "node:path";
var SESSION_COOKIE_NAME = "vivamus_session";
var SESSION_TTL_SECONDS = 60 * 60 * 12;
var cachedPersistedSecret = null;
var cachedSecretPath = null;
function resolveSecretFilePath() {
  const explicit = process.env["SESSION_SECRET_FILE"]?.trim();
  if (explicit) return path3.resolve(explicit);
  const sqlitePath = process.env["SQLITE_DB_PATH"]?.trim();
  if (sqlitePath) {
    if (sqlitePath === ":memory:") return null;
    return path3.join(path3.dirname(path3.resolve(sqlitePath)), ".vivamus-session-secret");
  }
  return path3.resolve(process.cwd(), "data", ".vivamus-session-secret");
}
function getSessionSecret() {
  const envSecret = process.env["SESSION_SECRET"]?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  const secretPath = resolveSecretFilePath();
  if (!secretPath) {
    if (!cachedPersistedSecret) {
      cachedPersistedSecret = crypto.randomBytes(48).toString("hex");
    }
    return cachedPersistedSecret;
  }
  if (cachedPersistedSecret && cachedSecretPath === secretPath) {
    return cachedPersistedSecret;
  }
  try {
    if (fs2.existsSync(secretPath)) {
      const existing = fs2.readFileSync(secretPath, "utf8").trim();
      if (existing.length >= 32) {
        cachedPersistedSecret = existing;
        cachedSecretPath = secretPath;
        return existing;
      }
    }
  } catch {
  }
  const dir = path3.dirname(secretPath);
  if (!fs2.existsSync(dir)) {
    fs2.mkdirSync(dir, { recursive: true, mode: 448 });
  }
  const generated = crypto.randomBytes(48).toString("hex");
  try {
    fs2.writeFileSync(secretPath, generated, { mode: 384, flag: "wx" });
    cachedPersistedSecret = generated;
    cachedSecretPath = secretPath;
    return generated;
  } catch (err) {
    const code = err?.code;
    if (code === "EEXIST") {
      const existing = fs2.readFileSync(secretPath, "utf8").trim();
      if (existing.length >= 32) {
        cachedPersistedSecret = existing;
        cachedSecretPath = secretPath;
        return existing;
      }
    }
    fs2.writeFileSync(secretPath, generated, { mode: 384 });
    cachedPersistedSecret = generated;
    cachedSecretPath = secretPath;
    return generated;
  }
}
function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifySecret(plain, storedHash) {
  if (!storedHash || !storedHash.includes(":")) {
    return false;
  }
  const [salt, originalHex] = storedHash.split(":");
  if (!salt || !originalHex) return false;
  const derivedBuf = crypto.scryptSync(plain, salt, 64);
  const originalBuf = Buffer.from(originalHex, "hex");
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}
var lastIssuedAtMs = 0;
function signSessionToken(payload, ttlSeconds = SESSION_TTL_SECONDS) {
  const nowMs = Date.now();
  const iatMs = nowMs > lastIssuedAtMs ? nowMs : lastIssuedAtMs + 1;
  lastIssuedAtMs = iatMs;
  const fullPayload = {
    ...payload,
    jti: crypto.randomBytes(16).toString("hex"),
    iatMs,
    exp: Math.floor(nowMs / 1e3) + ttlSeconds
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `vva.${encoded}.${sig}`;
}
function verifySessionToken(token) {
  if (!token.startsWith("vva.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1e3)) {
      return null;
    }
    if (!parsed.userId || !parsed.jti || typeof parsed.iatMs !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}
function isHttpsRequest(req) {
  if (req.secure) return true;
  const forwardedProto = req.headers["x-forwarded-proto"];
  if (typeof forwardedProto === "string") {
    return forwardedProto.split(",")[0]?.trim().toLowerCase() === "https";
  }
  return false;
}
function setSessionCookie(req, res, token, ttlSeconds = SESSION_TTL_SECONDS) {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${ttlSeconds}`
  ];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function clearSessionCookie(req, res) {
  const isHttps = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "Max-Age=0"
  ];
  if (isHttps) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.append("Set-Cookie", parts.join("; "));
}
function verifyCookieCsrf(req) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const customHeader = req.headers["x-requested-with"];
  if (typeof customHeader === "string" && customHeader.trim().length > 0) {
    return true;
  }
  const origin = req.headers["origin"];
  const expectedHost = (req.headers["x-forwarded-host"] || req.headers["host"] || "").toString().split(",")[0]?.trim();
  if (typeof origin === "string" && expectedHost) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === expectedHost) return true;
    } catch {
      return false;
    }
  }
  return false;
}

// src/server/sessionStore.ts
import { eq } from "drizzle-orm";
var REVOKED_JTI_KEY = "session_revocations";
var USER_MIN_IAT_KEY = "session_user_min_iat";
var revokedJtiCache = /* @__PURE__ */ new Map();
var userMinIatCache = /* @__PURE__ */ new Map();
var hydratedFromDb = false;
async function ensureHydrated() {
  if (hydratedFromDb) return;
  try {
    const [jtiRow] = await db.select().from(systemConfig3).where(eq(systemConfig3.key, REVOKED_JTI_KEY)).limit(1);
    if (jtiRow?.value && typeof jtiRow.value === "object") {
      const nowSec = Math.floor(Date.now() / 1e3);
      for (const [jti, exp] of Object.entries(jtiRow.value)) {
        if (typeof exp === "number" && exp > nowSec) {
          revokedJtiCache.set(jti, exp);
        }
      }
    }
    const [minIatRow] = await db.select().from(systemConfig3).where(eq(systemConfig3.key, USER_MIN_IAT_KEY)).limit(1);
    if (minIatRow?.value && typeof minIatRow.value === "object") {
      for (const [uidStr, minIat] of Object.entries(minIatRow.value)) {
        const uid = Number(uidStr);
        if (Number.isInteger(uid) && typeof minIat === "number") {
          userMinIatCache.set(uid, minIat);
        }
      }
    }
    hydratedFromDb = true;
  } catch {
  }
}
async function persistMap(key, payload, description) {
  try {
    const existing = await db.select().from(systemConfig3).where(eq(systemConfig3.key, key)).limit(1);
    if (existing[0]) {
      await db.update(systemConfig3).set({ value: payload, updatedAt: /* @__PURE__ */ new Date() }).where(eq(systemConfig3.key, key));
    } else {
      await db.insert(systemConfig3).values({
        key,
        value: payload,
        description
      });
    }
  } catch (err) {
    console.error("Failed to persist session revocation state:", err);
  }
}
async function revokeSessionToken(jti, exp) {
  await ensureHydrated();
  const nowSec = Math.floor(Date.now() / 1e3);
  for (const [k, v] of revokedJtiCache.entries()) {
    if (v <= nowSec) revokedJtiCache.delete(k);
  }
  revokedJtiCache.set(jti, exp);
  const obj = {};
  for (const [k, v] of revokedJtiCache.entries()) {
    obj[k] = v;
  }
  await persistMap(REVOKED_JTI_KEY, obj, "Revoked session token IDs");
}
async function revokeUserSessions(userId) {
  await ensureHydrated();
  const prev = userMinIatCache.get(userId) ?? 0;
  const cutoff = Math.max(Date.now(), prev + 1);
  userMinIatCache.set(userId, cutoff);
  const obj = {};
  for (const [k, v] of userMinIatCache.entries()) {
    obj[String(k)] = v;
  }
  await persistMap(USER_MIN_IAT_KEY, obj, "Per-user minimum valid session issued-at timestamp");
  return cutoff;
}
async function isSessionInvalidated(userId, jti, iatMs) {
  await ensureHydrated();
  const revokedExp = revokedJtiCache.get(jti);
  if (revokedExp && revokedExp > Math.floor(Date.now() / 1e3)) {
    return true;
  }
  const minIat = userMinIatCache.get(userId);
  if (minIat !== void 0 && iatMs <= minIat) {
    return true;
  }
  return false;
}

// src/middleware/auth.ts
function isGoogleSsoEnabled() {
  return process.env["ENABLE_GOOGLE_SSO"] === "true";
}
var VALID_ROLES = /* @__PURE__ */ new Set([
  "SUPER_ADMIN",
  "HR_MANAGER",
  "SUPERVISOR",
  "EMPLOYEE"
]);
async function validateUserIdentityAndScope(userRow) {
  if (!userRow.isActive) {
    return { ok: false, status: 403, error: "Account is disabled" };
  }
  if (!VALID_ROLES.has(userRow.role)) {
    return { ok: false, status: 403, error: "Forbidden: Invalid account role" };
  }
  if (!userRow.companyId) {
    return { ok: false, status: 403, error: "Forbidden: Account has no valid company association" };
  }
  if (userRow.role === "EMPLOYEE") {
    if (!userRow.employeeId) {
      return { ok: false, status: 403, error: "Forbidden: Employee account has no valid employee profile" };
    }
    const [emp] = await db.select({ id: employees3.id, companyId: employees3.companyId, status: employees3.status }).from(employees3).where(and(eq2(employees3.id, userRow.employeeId), eq2(employees3.companyId, userRow.companyId))).limit(1);
    if (!emp || emp.status === "TERMINATED" || emp.status === "SUSPENDED") {
      return { ok: false, status: 403, error: "Forbidden: Employee profile is missing or inactive" };
    }
  }
  return { ok: true };
}
async function authenticateRequest(req) {
  const authHeader = req.headers.authorization;
  let token = "";
  let usedCookie = false;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice("Bearer ".length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    const cookieTok = cookies[SESSION_COOKIE_NAME];
    if (cookieTok) {
      token = cookieTok.trim();
      usedCookie = true;
    }
  }
  if (!token) {
    return { ok: false, status: 401, error: "Unauthorized: Missing authentication token" };
  }
  if (usedCookie && !verifyCookieCsrf(req)) {
    return { ok: false, status: 403, error: "Forbidden: Invalid request origin" };
  }
  try {
    if (token.startsWith("vva.")) {
      const payload = verifySessionToken(token);
      if (!payload) {
        return { ok: false, status: 401, error: "Unauthorized: Invalid or expired session" };
      }
      if (await isSessionInvalidated(payload.userId, payload.jti, payload.iatMs)) {
        return { ok: false, status: 401, error: "Unauthorized: Session has been revoked" };
      }
      const [userRow2] = await db.select().from(users3).where(eq2(users3.id, payload.userId)).limit(1);
      if (!userRow2) {
        return { ok: false, status: 401, error: "Unauthorized: Account not found" };
      }
      if (userRow2.role !== payload.role || userRow2.companyId !== payload.companyId) {
        return { ok: false, status: 401, error: "Unauthorized: Session claims no longer match account state" };
      }
      const identityCheck2 = await validateUserIdentityAndScope(userRow2);
      if (!identityCheck2.ok) {
        return identityCheck2;
      }
      return {
        ok: true,
        auth: {
          userId: userRow2.id,
          uid: userRow2.uid,
          email: userRow2.email,
          displayName: userRow2.displayName,
          role: userRow2.role,
          companyId: userRow2.companyId,
          employeeId: userRow2.employeeId,
          supervisorDepartmentId: userRow2.supervisorDepartmentId,
          authType: "session",
          tokenJti: payload.jti,
          tokenExp: payload.exp
        }
      };
    }
    if (!isGoogleSsoEnabled()) {
      await recordAudit({
        companyId: null,
        actorUserId: null,
        actorName: "Google SSO",
        action: "GOOGLE_SSO_DISABLED_REJECTED",
        entityType: "auth",
        entityId: "google-sso",
        ipAddress: req.ip
      });
      return {
        ok: false,
        status: 403,
        error: "Google SSO is disabled on this server"
      };
    }
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? "").trim().toLowerCase();
    let [userRow] = await db.select().from(users3).where(eq2(users3.uid, decoded.uid)).limit(1);
    if (!userRow && email && decoded.email_verified === true) {
      const byEmail = await db.select().from(users3).where(eq2(users3.email, email)).limit(2);
      if (byEmail.length > 1) {
        return { ok: false, status: 403, error: "Forbidden: Ambiguous Google SSO account association" };
      }
      const candidate = byEmail[0];
      if (candidate) {
        const isLocalPlaceholder = candidate.uid.startsWith("admin:") || candidate.uid.startsWith("usr:") || candidate.uid.startsWith("emp:");
        if (!isLocalPlaceholder && candidate.uid !== decoded.uid) {
          return { ok: false, status: 403, error: "Forbidden: Google account UID mismatch" };
        }
        const preCheck = await validateUserIdentityAndScope(candidate);
        if (!preCheck.ok) {
          return preCheck;
        }
        const [updated] = await db.update(users3).set({ uid: decoded.uid, lastLoginAt: /* @__PURE__ */ new Date() }).where(eq2(users3.id, candidate.id)).returning();
        userRow = updated;
      }
    }
    if (!userRow) {
      await recordAudit({
        companyId: null,
        actorUserId: null,
        actorName: email || decoded.uid,
        action: "GOOGLE_SSO_UNPROVISIONED_REJECTED",
        entityType: "auth",
        entityId: decoded.uid,
        newValues: { email: email || null },
        ipAddress: req.ip
      });
      return {
        ok: false,
        status: 403,
        error: "Forbidden: Account is not provisioned for Google SSO. Contact your administrator."
      };
    }
    const identityCheck = await validateUserIdentityAndScope(userRow);
    if (!identityCheck.ok) {
      return identityCheck;
    }
    return {
      ok: true,
      auth: {
        userId: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        displayName: userRow.displayName,
        role: userRow.role,
        companyId: userRow.companyId,
        employeeId: userRow.employeeId,
        supervisorDepartmentId: userRow.supervisorDepartmentId,
        authType: "firebase"
      }
    };
  } catch (error) {
    console.error("Authentication error:", error instanceof Error ? error.message : "verification failed");
    return { ok: false, status: 401, error: "Unauthorized: Token verification failed" };
  }
}
var requireAuth = async (req, res, next) => {
  const result = await authenticateRequest(req);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  req.auth = result.auth;
  next();
};
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({ error: "Forbidden: Insufficient permissions for this action" });
      return;
    }
    next();
  };
}
function requireCompany(req, res, next) {
  if (!req.auth?.companyId) {
    res.status(403).json({ error: "Forbidden: Company association is required" });
    return;
  }
  next();
}
function isSupervisorScopeValid(authCtx) {
  return authCtx.role !== "SUPERVISOR" || Boolean(authCtx.supervisorDepartmentId);
}
function isEmployeeIdentityValid(authCtx) {
  return authCtx.role !== "EMPLOYEE" || Boolean(authCtx.employeeId);
}

// src/server/backupService.ts
import crypto2 from "node:crypto";
import fs4 from "node:fs";
import os from "node:os";
import path5 from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";

// src/server/logger.ts
import fs3 from "node:fs";
import path4 from "node:path";
var SENSITIVE_KEY_RE = /password|secret|pin|token|authorization|cookie|hash|privatekey|apikey/i;
var MAX_LOG_BYTES = 10 * 1024 * 1024;
var MAX_LOG_FILES = 14;
function getLogDirectory() {
  return path4.resolve(process.env["LOG_DIR"] || path4.join(process.cwd(), "logs"));
}
function redactSensitive(value, depth = 0) {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === void 0) return value;
  if (typeof value === "string") {
    if (value.startsWith("Bearer ")) return "Bearer [REDACTED]";
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactSensitive(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}
function pruneOldLogs(logDir) {
  try {
    const files = fs3.readdirSync(logDir).filter((f) => f.startsWith("vivamus-") && f.endsWith(".log")).sort();
    while (files.length > MAX_LOG_FILES) {
      const oldest = files.shift();
      if (oldest) {
        fs3.unlinkSync(path4.join(logDir, oldest));
      }
    }
  } catch {
  }
}
function writeStructuredLog(level, message, meta) {
  const timestamp2 = (/* @__PURE__ */ new Date()).toISOString();
  const safeMeta = meta ? redactSensitive(meta) : void 0;
  const entry = JSON.stringify({ timestamp: timestamp2, level, message, ...safeMeta ? { meta: safeMeta } : {} });
  if (process.env["VITEST"] !== "true") {
    if (level === "error") {
      console.error(entry);
    } else if (level === "warn") {
      console.warn(entry);
    } else {
      console.log(entry);
    }
  }
  try {
    const logDir = getLogDirectory();
    fs3.mkdirSync(logDir, { recursive: true });
    const day = timestamp2.slice(0, 10);
    let filePath = path4.join(logDir, `vivamus-${day}.log`);
    if (fs3.existsSync(filePath)) {
      const stat = fs3.statSync(filePath);
      if (stat.size >= MAX_LOG_BYTES) {
        filePath = path4.join(logDir, `vivamus-${day}-${Date.now()}.log`);
      }
    }
    fs3.appendFileSync(filePath, `${entry}
`, "utf8");
    pruneOldLogs(logDir);
  } catch {
  }
}
var logger = {
  info: (message, meta) => writeStructuredLog("info", message, meta),
  warn: (message, meta) => writeStructuredLog("warn", message, meta),
  error: (message, meta) => writeStructuredLog("error", message, meta)
};

// src/server/backupService.ts
var SAFE_BACKUP_EXTS = /* @__PURE__ */ new Set([".db", ".sql", ".json"]);
var CORE_VERIFICATION_TABLES = [
  "companies",
  "company_settings",
  "departments",
  "employees",
  "users",
  "shifts",
  "attendance_records",
  "attendance_events",
  "leave_requests",
  "permission_requests",
  "audit_logs"
];
var backupTimer = null;
var lastAutoBackupAt = null;
var lastAutoBackupError = null;
function getBackupDirectory(customDir) {
  return path5.resolve(customDir || process.env["BACKUP_DIR"] || path5.join(process.cwd(), "backups", "auto"));
}
function resolveSafeBackupPath(fileName, customDir) {
  const baseDir = getBackupDirectory(customDir);
  const cleanName = path5.basename(fileName.trim());
  if (!cleanName || cleanName !== fileName.trim() || cleanName.includes("..")) {
    throw new Error("INVALID_BACKUP_NAME");
  }
  const ext = path5.extname(cleanName).toLowerCase();
  if (!SAFE_BACKUP_EXTS.has(ext)) {
    throw new Error("UNSUPPORTED_BACKUP_EXTENSION");
  }
  const resolved = path5.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path5.sep)) {
    throw new Error("INVALID_BACKUP_PATH");
  }
  return resolved;
}
function sha256File(filePath) {
  const hash = crypto2.createHash("sha256");
  const buf = fs4.readFileSync(filePath);
  hash.update(buf);
  return hash.digest("hex");
}
function inspectSqliteArchiveCounts(dbFilePath) {
  const conn = new DatabaseSync2(dbFilePath, { readOnly: true });
  try {
    const check = conn.prepare("PRAGMA integrity_check;").get();
    const integrityOk = check?.integrity_check === "ok";
    const counts = {};
    const existingTables = new Set(
      conn.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)
    );
    for (const table of CORE_VERIFICATION_TABLES) {
      if (!existingTables.has(table)) continue;
      const row = conn.prepare(`SELECT COUNT(*) AS cnt FROM "${table}"`).get();
      counts[table] = Number(row.cnt ?? 0);
    }
    return { integrityOk, counts };
  } finally {
    conn.close();
  }
}
async function createDatabaseBackup(options) {
  const backupDir = getBackupDirectory(options?.backupDir);
  fs4.mkdirSync(backupDir, { recursive: true });
  const stamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  const safeLabel = options?.label ? `-${options.label.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24)}` : "";
  if (isSqliteMode) {
    const sourcePath = options?.sqliteDbPath || getSqliteFilePath();
    const fileName = `vivamus-sqlite-${stamp}${safeLabel}.db`;
    const targetPath = path5.join(backupDir, fileName);
    const escapedTarget = targetPath.replace(/'/g, "''");
    const activeSqlite = !options?.sqliteDbPath ? getSqliteInstance() : void 0;
    if (activeSqlite) {
      activeSqlite.exec(`VACUUM INTO '${escapedTarget}';`);
    } else {
      const tempConn = new DatabaseSync2(sourcePath);
      try {
        tempConn.exec("PRAGMA busy_timeout = 5000;");
        tempConn.exec(`VACUUM INTO '${escapedTarget}';`);
      } finally {
        tempConn.close();
      }
    }
    const inspection = inspectSqliteArchiveCounts(targetPath);
    if (!inspection.integrityOk) {
      fs4.unlinkSync(targetPath);
      throw new Error("SQLITE_BACKUP_INTEGRITY_FAILED");
    }
    const stat = fs4.statSync(targetPath);
    const meta = {
      fileName,
      engine: "sqlite",
      format: "sqlite_db",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      sizeBytes: stat.size,
      sha256: sha256File(targetPath),
      integrityOk: inspection.integrityOk,
      label: options?.label,
      tableCounts: inspection.counts
    };
    fs4.writeFileSync(`${targetPath}.meta.json`, JSON.stringify(meta, null, 2), "utf8");
    const retention = options?.retentionCount ?? Math.max(3, Number(process.env["BACKUP_RETENTION_COUNT"] || 14));
    pruneOldBackups(retention, backupDir);
    logger.info("SQLite database backup created", { fileName, sizeBytes: stat.size, label: options?.label });
    return meta;
  }
  if (!pool) {
    throw new Error("POSTGRES_POOL_UNAVAILABLE");
  }
  try {
    const fileName = `vivamus-pg-${stamp}${safeLabel}.sql`;
    const targetPath = path5.join(backupDir, fileName);
    execFileSync(
      "pg_dump",
      [
        "--no-owner",
        "--no-privileges",
        "-h",
        process.env["SQL_HOST"] || "127.0.0.1",
        "-p",
        String(process.env["SQL_PORT"] || 5432),
        "-U",
        process.env["SQL_USER"] || "postgres",
        "-d",
        process.env["SQL_DB_NAME"] || "vivamus_attendance",
        "-f",
        targetPath
      ],
      {
        env: { ...process.env, PGPASSWORD: process.env["SQL_PASSWORD"] || "" },
        stdio: "pipe"
      }
    );
    const stat = fs4.statSync(targetPath);
    const counts = {};
    for (const table of CORE_VERIFICATION_TABLES) {
      const r = await pool.query(`SELECT COUNT(*)::int AS cnt FROM "${table}"`);
      counts[table] = Number(r.rows[0]?.cnt ?? 0);
    }
    const meta = {
      fileName,
      engine: "postgresql",
      format: "pg_dump_sql",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      sizeBytes: stat.size,
      sha256: sha256File(targetPath),
      integrityOk: stat.size > 0,
      label: options?.label,
      tableCounts: counts
    };
    fs4.writeFileSync(`${targetPath}.meta.json`, JSON.stringify(meta, null, 2), "utf8");
    pruneOldBackups(options?.retentionCount ?? Math.max(3, Number(process.env["BACKUP_RETENTION_COUNT"] || 14)), backupDir);
    logger.info("PostgreSQL pg_dump backup created", { fileName, sizeBytes: stat.size });
    return meta;
  } catch {
    const fileName = `vivamus-pg-${stamp}${safeLabel}.json`;
    const targetPath = path5.join(backupDir, fileName);
    const snapshot = {};
    const counts = {};
    const tablesRes = await pool.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
    );
    for (const row of tablesRes.rows) {
      const tbl = row.tablename;
      const dataRes = await pool.query(`SELECT * FROM "${tbl}"`);
      snapshot[tbl] = dataRes.rows;
      if (CORE_VERIFICATION_TABLES.includes(tbl)) {
        counts[tbl] = dataRes.rows.length;
      }
    }
    fs4.writeFileSync(
      targetPath,
      JSON.stringify({ engine: "postgresql", exportedAt: (/* @__PURE__ */ new Date()).toISOString(), tables: snapshot }, null, 2),
      "utf8"
    );
    const stat = fs4.statSync(targetPath);
    const meta = {
      fileName,
      engine: "postgresql",
      format: "pg_json_snapshot",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      sizeBytes: stat.size,
      sha256: sha256File(targetPath),
      integrityOk: true,
      label: options?.label,
      tableCounts: counts
    };
    fs4.writeFileSync(`${targetPath}.meta.json`, JSON.stringify(meta, null, 2), "utf8");
    pruneOldBackups(options?.retentionCount ?? Math.max(3, Number(process.env["BACKUP_RETENTION_COUNT"] || 14)), backupDir);
    logger.info("PostgreSQL JSON snapshot backup created", { fileName, sizeBytes: stat.size });
    return meta;
  }
}
function listBackups(customDir) {
  const backupDir = getBackupDirectory(customDir);
  if (!fs4.existsSync(backupDir)) return [];
  const files = fs4.readdirSync(backupDir).filter((f) => SAFE_BACKUP_EXTS.has(path5.extname(f).toLowerCase()));
  const results = [];
  for (const fileName of files) {
    const filePath = path5.join(backupDir, fileName);
    const stat = fs4.statSync(filePath);
    const metaPath = `${filePath}.meta.json`;
    if (fs4.existsSync(metaPath)) {
      try {
        const parsed = JSON.parse(fs4.readFileSync(metaPath, "utf8"));
        results.push({ ...parsed, fileName, sizeBytes: stat.size });
        continue;
      } catch {
      }
    }
    const ext = path5.extname(fileName).toLowerCase();
    results.push({
      fileName,
      engine: ext === ".db" ? "sqlite" : "postgresql",
      format: ext === ".db" ? "sqlite_db" : ext === ".sql" ? "pg_dump_sql" : "pg_json_snapshot",
      createdAt: stat.mtime.toISOString(),
      sizeBytes: stat.size,
      sha256: sha256File(filePath),
      integrityOk: stat.size > 0
    });
  }
  return results.sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
}
function pruneOldBackups(retentionCount, customDir) {
  const keep = Math.max(1, retentionCount);
  const backups = listBackups(customDir);
  if (backups.length <= keep) return 0;
  const backupDir = getBackupDirectory(customDir);
  const toDelete = backups.slice(keep);
  let removed = 0;
  for (const item of toDelete) {
    if (item.label === "pre-restore" && backups.length - removed <= keep + 3) {
      continue;
    }
    try {
      const target = resolveSafeBackupPath(item.fileName, customDir);
      if (fs4.existsSync(target)) fs4.unlinkSync(target);
      const meta = `${target}.meta.json`;
      if (fs4.existsSync(meta)) fs4.unlinkSync(meta);
      removed += 1;
    } catch {
    }
  }
  if (removed > 0) {
    logger.info("Pruned expired backups", { backupDir, removed, kept: backups.length - removed });
  }
  return removed;
}
function verifyBackupArchive(fileName, options) {
  const targetPath = resolveSafeBackupPath(fileName, options?.backupDir);
  if (!fs4.existsSync(targetPath)) {
    throw new Error("BACKUP_NOT_FOUND");
  }
  const metaPath = `${targetPath}.meta.json`;
  let sha256Matches = true;
  if (fs4.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs4.readFileSync(metaPath, "utf8"));
      sha256Matches = sha256File(targetPath) === meta.sha256;
    } catch {
      sha256Matches = false;
    }
  }
  const ext = path5.extname(targetPath).toLowerCase();
  if (ext === ".db") {
    const tmpDir = fs4.mkdtempSync(path5.join(os.tmpdir(), "vivamus-verify-"));
    try {
      const tempCopy = path5.join(tmpDir, path5.basename(targetPath));
      fs4.copyFileSync(targetPath, tempCopy);
      const inspection = inspectSqliteArchiveCounts(tempCopy);
      const hasCompaniesTable = typeof inspection.counts["companies"] === "number";
      const valid2 = sha256Matches && inspection.integrityOk && hasCompaniesTable;
      return {
        fileName: path5.basename(targetPath),
        valid: valid2,
        sha256Matches,
        integrityOk: inspection.integrityOk,
        tableCounts: inspection.counts,
        details: valid2 ? "Isolated SQLite integrity check (PRAGMA integrity_check=ok) and SHA-256 checksum verified." : "Backup verification failed checksum or SQLite integrity checks."
      };
    } finally {
      fs4.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
  if (ext === ".json") {
    const parsed = JSON.parse(fs4.readFileSync(targetPath, "utf8"));
    const counts = {};
    const valid2 = Boolean(parsed?.tables && typeof parsed.tables === "object" && sha256Matches);
    if (parsed?.tables) {
      for (const tbl of CORE_VERIFICATION_TABLES) {
        if (Array.isArray(parsed.tables[tbl])) {
          counts[tbl] = parsed.tables[tbl].length;
        }
      }
    }
    return {
      fileName: path5.basename(targetPath),
      valid: valid2,
      sha256Matches,
      integrityOk: valid2,
      tableCounts: counts,
      details: valid2 ? "JSON snapshot checksum and table structure verified." : "Invalid snapshot JSON or checksum."
    };
  }
  const contentHead = fs4.readFileSync(targetPath, "utf8").slice(0, 4096);
  const looksSql = contentHead.includes("PostgreSQL") || contentHead.includes("CREATE TABLE") || contentHead.includes("SET ");
  const valid = sha256Matches && looksSql;
  return {
    fileName: path5.basename(targetPath),
    valid,
    sha256Matches,
    integrityOk: valid,
    tableCounts: {},
    details: valid ? "PostgreSQL SQL dump header and SHA-256 checksum verified." : "SQL dump verification failed."
  };
}
async function restoreFromBackup(fileName, options) {
  const backupDir = getBackupDirectory(options?.backupDir);
  const verification = verifyBackupArchive(fileName, { backupDir });
  if (!verification.valid) {
    throw new Error("BACKUP_VERIFICATION_FAILED");
  }
  const ext = path5.extname(fileName).toLowerCase();
  if (!isSqliteMode || ext !== ".db") {
    throw new Error("AUTOMATED_RESTORE_REQUIRES_SQLITE_DB_OR_HOST_PSQL");
  }
  const sourceBackupPath = resolveSafeBackupPath(fileName, backupDir);
  const liveDbPath = options?.sqliteDbPath || getSqliteFilePath();
  const safety = await createDatabaseBackup({
    label: "pre-restore",
    backupDir,
    sqliteDbPath: liveDbPath
  });
  const usingGlobal = !options?.sqliteDbPath && Boolean(global._sqliteInstance);
  if (usingGlobal && global._sqliteInstance) {
    try {
      global._sqliteInstance.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
    }
    global._sqliteInstance.close();
    global._sqliteInstance = void 0;
  }
  try {
    for (const sidecar of [`${liveDbPath}-wal`, `${liveDbPath}-shm`]) {
      if (fs4.existsSync(sidecar)) {
        fs4.unlinkSync(sidecar);
      }
    }
    fs4.copyFileSync(sourceBackupPath, liveDbPath);
    const check = inspectSqliteArchiveCounts(liveDbPath);
    if (!check.integrityOk) {
      throw new Error("RESTORED_DB_INTEGRITY_FAILED");
    }
    if (usingGlobal) {
      global._sqliteInstance = initStandaloneSqliteDb(liveDbPath);
    }
    logger.warn("SQLite database restored from verified backup archive", {
      restoredFrom: fileName,
      safetyBackup: safety.fileName
    });
    return { restored: true, safetyBackupFile: safety.fileName, verification };
  } catch (err) {
    const safetyPath = resolveSafeBackupPath(safety.fileName, backupDir);
    if (fs4.existsSync(safetyPath)) {
      fs4.copyFileSync(safetyPath, liveDbPath);
      if (usingGlobal) {
        global._sqliteInstance = initStandaloneSqliteDb(liveDbPath);
      }
    }
    throw err;
  }
}
function getBackupStatusSummary() {
  const backups = listBackups();
  return {
    backupDir: getBackupDirectory(),
    totalBackups: backups.length,
    latestBackup: backups[0] ?? null,
    lastAutoBackupAt,
    lastAutoBackupError
  };
}
function startBackupScheduler() {
  if (process.env["VITEST"] === "true" || backupTimer) return;
  const hours = Math.max(1, Number(process.env["BACKUP_INTERVAL_HOURS"] || 12));
  const intervalMs = hours * 60 * 60 * 1e3;
  const runTick = async () => {
    try {
      const meta = await createDatabaseBackup({ label: "scheduled" });
      lastAutoBackupAt = meta.createdAt;
      lastAutoBackupError = null;
    } catch (err) {
      lastAutoBackupError = err instanceof Error ? err.message : "Scheduled backup error";
      logger.error("Scheduled database backup failed", { error: lastAutoBackupError });
    }
  };
  const existing = listBackups();
  const latestMs = existing[0] ? new Date(existing[0].createdAt).getTime() : 0;
  if (!latestMs || Date.now() - latestMs >= intervalMs) {
    setTimeout(() => {
      void runTick();
    }, 1e4).unref();
  }
  backupTimer = setInterval(() => {
    void runTick();
  }, intervalMs);
  backupTimer.unref();
}
function stopBackupScheduler() {
  if (backupTimer) {
    clearInterval(backupTimer);
    backupTimer = null;
  }
}

// src/server/routes/authAndSetup.ts
import { Router } from "express";
import { and as and3, eq as eq6 } from "drizzle-orm";
import { z } from "zod";

// src/server/rateLimit.ts
var ipWindowStore = /* @__PURE__ */ new Map();
var failureStore = /* @__PURE__ */ new Map();
function getClientIp(req) {
  return req.ip || req.socket.remoteAddress || "unknown";
}
function createIpRateLimiter(options) {
  const keyPrefix = options?.keyPrefix ?? "auth";
  return (req, res, next) => {
    const windowMs = options?.windowMs ?? Number(process.env["RATE_LIMIT_WINDOW_MS"] || 5 * 60 * 1e3);
    const maxRequests = options?.maxRequests ?? Number(process.env["RATE_LIMIT_MAX_ATTEMPTS"] || 30);
    const now = Date.now();
    const key = `${keyPrefix}:${getClientIp(req)}`;
    let entry = ipWindowStore.get(key);
    if (!entry) {
      entry = { timestamps: [] };
      ipWindowStore.set(key, entry);
    }
    entry.timestamps = entry.timestamps.filter((ts) => now - ts < windowMs);
    if (entry.timestamps.length >= maxRequests) {
      const oldest = entry.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: "Too many authentication attempts. Please try again later."
      });
      return;
    }
    entry.timestamps.push(now);
    next();
  };
}
function isAuthTargetThrottled(req, scope, identifier) {
  const now = Date.now();
  const key = `${scope}:${getClientIp(req)}:${identifier.trim().toLowerCase()}`;
  const entry = failureStore.get(key);
  if (!entry || !entry.lockedUntilMs) {
    return { throttled: false, retryAfterSec: 0 };
  }
  if (entry.lockedUntilMs <= now) {
    failureStore.delete(key);
    return { throttled: false, retryAfterSec: 0 };
  }
  return {
    throttled: true,
    retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntilMs - now) / 1e3))
  };
}
function recordAuthTargetFailure(req, scope, identifier, options) {
  const now = Date.now();
  const maxFailures = options?.maxFailures ?? 5;
  const windowMs = options?.windowMs ?? 15 * 60 * 1e3;
  const lockoutMs = options?.lockoutMs ?? 15 * 60 * 1e3;
  const key = `${scope}:${getClientIp(req)}:${identifier.trim().toLowerCase()}`;
  const existing = failureStore.get(key);
  if (!existing || now - existing.windowStartMs > windowMs) {
    failureStore.set(key, {
      failures: 1,
      windowStartMs: now,
      lockedUntilMs: maxFailures <= 1 ? now + lockoutMs : null
    });
    return;
  }
  existing.failures += 1;
  if (existing.failures >= maxFailures) {
    existing.lockedUntilMs = now + lockoutMs;
  }
}
function clearAuthTargetFailures(req, scope, identifier) {
  const key = `${scope}:${getClientIp(req)}:${identifier.trim().toLowerCase()}`;
  failureStore.delete(key);
}

// src/server/attendanceEngine.ts
function parseTimeToMinutes(hhmm) {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  return h * 60 + m;
}
function getZonedDateParts(date2, timeZone) {
  const safeTz = timeZone || "Africa/Cairo";
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short"
  });
  const parts = formatter.formatToParts(date2);
  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hourNum = Number(map["hour"] === "24" ? "0" : map["hour"] ?? "0");
  const minNum = Number(map["minute"] ?? "0");
  const weekdayMap = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6
  };
  return {
    dateStr: `${map["year"]}-${map["month"]}-${map["day"]}`,
    timeStr: `${String(hourNum).padStart(2, "0")}:${String(minNum).padStart(2, "0")}`,
    dayOfWeek: weekdayMap[map["weekday"] ?? "Sun"] ?? 0,
    minutesOfDay: hourNum * 60 + minNum
  };
}
function zonedDateTimeToUtc(dateStr, timeStr, timeZone) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const utcGuess = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0, 0));
  const zonedCheck = new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone || "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(utcGuess);
  const map = {};
  for (const p of zonedCheck) map[p.type] = p.value;
  const zh = Number(map["hour"] === "24" ? "0" : map["hour"] ?? "0");
  const zMin = Number(map["minute"] ?? "0");
  const zDate = Date.UTC(
    Number(map["year"]),
    Number(map["month"]) - 1,
    Number(map["day"]),
    zh,
    zMin,
    0
  );
  const offsetMs = zDate - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offsetMs);
}
function addDaysToDateStr(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}
function resolveWorkDateForTimestamp(timestamp2, shift, timeZone) {
  const parts = getZonedDateParts(timestamp2, timeZone);
  if (!shift.isOvernight) {
    return parts.dateStr;
  }
  const endMin = parseTimeToMinutes(shift.endTime);
  if (parts.minutesOfDay <= endMin + 120) {
    return addDaysToDateStr(parts.dateStr, -1);
  }
  return parts.dateStr;
}
function calculateAttendanceMetrics(params) {
  const { workDate, checkInAt, checkOutAt, shift, timeZone, approvedPermissions = [] } = params;
  const shiftStartUtc = zonedDateTimeToUtc(workDate, shift.startTime, timeZone);
  const endDateStr = shift.isOvernight ? addDaysToDateStr(workDate, 1) : workDate;
  const shiftEndUtc = zonedDateTimeToUtc(endDateStr, shift.endTime, timeZone);
  const isFlexible = shift.shiftType === "FLEXIBLE";
  let permissionWaivedLateMin = 0;
  let permissionWaivedEarlyMin = 0;
  for (const perm of approvedPermissions) {
    if (perm.permissionType === "LATE_ARRIVAL" || perm.permissionType === "PERSONAL" || perm.permissionType === "MEDICAL") {
      permissionWaivedLateMin += perm.durationMinutes;
    }
    if (perm.permissionType === "EARLY_DEPARTURE" || perm.permissionType === "PERSONAL" || perm.permissionType === "MEDICAL") {
      permissionWaivedEarlyMin += perm.durationMinutes;
    }
  }
  let lateMinutes = 0;
  if (!isFlexible) {
    const rawArrivalDiffMin = Math.floor((checkInAt.getTime() - shiftStartUtc.getTime()) / 6e4);
    if (rawArrivalDiffMin > shift.graceMinutes) {
      lateMinutes = rawArrivalDiffMin - shift.graceMinutes;
    }
    lateMinutes = Math.max(0, lateMinutes - permissionWaivedLateMin);
  }
  if (!checkOutAt) {
    return {
      status: lateMinutes > 0 ? "LATE" : "INCOMPLETE",
      workedMinutes: 0,
      regularMinutes: 0,
      lateMinutes,
      earlyLeaveMinutes: 0,
      overtimeMinutes: 0,
      breakMinutes: 0
    };
  }
  const grossMinutes = Math.max(0, Math.floor((checkOutAt.getTime() - checkInAt.getTime()) / 6e4));
  const expectedNetMinutes = Math.round(shift.expectedHours * 60);
  const appliedBreak = grossMinutes > 240 ? Math.min(shift.breakMinutes, grossMinutes - 60) : 0;
  const netWorkedMinutes = Math.max(0, grossMinutes - appliedBreak);
  const rawEarlyMin = isFlexible ? expectedNetMinutes - netWorkedMinutes : Math.floor((shiftEndUtc.getTime() - checkOutAt.getTime()) / 6e4);
  const earlyLeaveMinutes = rawEarlyMin > 0 ? Math.max(0, rawEarlyMin - permissionWaivedEarlyMin) : 0;
  let overtimeMinutes = 0;
  if (shift.overtimeEnabled) {
    const excessNet = netWorkedMinutes - expectedNetMinutes;
    const candidateOvertime = isFlexible ? Math.max(0, excessNet) : Math.min(
      Math.max(0, Math.floor((checkOutAt.getTime() - shiftEndUtc.getTime()) / 6e4)),
      Math.max(0, excessNet)
    );
    if (candidateOvertime >= shift.overtimeStartAfterMinutes) {
      overtimeMinutes = candidateOvertime;
    }
  }
  const regularMinutes = Math.max(0, netWorkedMinutes - overtimeMinutes);
  let status = "PRESENT";
  if (lateMinutes > 0) {
    status = "LATE";
  } else if (earlyLeaveMinutes > 0) {
    status = "EARLY_LEAVE";
  } else if (overtimeMinutes > 0) {
    status = "OVERTIME";
  }
  return {
    status,
    workedMinutes: netWorkedMinutes,
    regularMinutes,
    lateMinutes,
    earlyLeaveMinutes,
    overtimeMinutes,
    breakMinutes: appliedBreak
  };
}

// src/server/demoSeeder.ts
import { and as and2, eq as eq3 } from "drizzle-orm";
async function ensureDefaultLeaveTypes(companyId) {
  const existing = await db.select().from(leaveTypes3).where(eq3(leaveTypes3.companyId, companyId));
  if (existing.length > 0) return;
  await db.insert(leaveTypes3).values([
    {
      companyId,
      code: "ANNUAL",
      name: "Annual Leave",
      nameAr: "\u0625\u062C\u0627\u0632\u0629 \u0633\u0646\u0648\u064A\u0629",
      defaultAnnualDays: 21,
      isPaid: true,
      requiresAttachment: false,
      color: "#2563EB",
      isActive: true
    },
    {
      companyId,
      code: "SICK",
      name: "Sick Leave",
      nameAr: "\u0625\u062C\u0627\u0632\u0629 \u0645\u0631\u0636\u064A\u0629",
      defaultAnnualDays: 14,
      isPaid: true,
      requiresAttachment: true,
      color: "#DC2626",
      isActive: true
    },
    {
      companyId,
      code: "EMERGENCY",
      name: "Emergency Leave",
      nameAr: "\u0625\u062C\u0627\u0632\u0629 \u0639\u0627\u0631\u0636\u0629",
      defaultAnnualDays: 7,
      isPaid: true,
      requiresAttachment: false,
      color: "#D97706",
      isActive: true
    },
    {
      companyId,
      code: "UNPAID",
      name: "Unpaid Leave",
      nameAr: "\u0625\u062C\u0627\u0632\u0629 \u0628\u062F\u0648\u0646 \u0631\u0627\u062A\u0628",
      defaultAnnualDays: 30,
      isPaid: false,
      requiresAttachment: false,
      color: "#64748B",
      isActive: true
    }
  ]);
}
async function seedVivamusDemoData(companyId, adminUserId, timeZone) {
  await ensureDefaultLeaveTypes(companyId);
  const existingDepts = await db.select().from(departments3).where(eq3(departments3.companyId, companyId));
  let opsDept = existingDepts.find((d) => d.code === "OPS") ?? existingDepts[0];
  let engDept = existingDepts.find((d) => d.code === "ENG");
  let hrDept = existingDepts.find((d) => d.code === "HR");
  if (!opsDept) {
    const [inserted] = await db.insert(departments3).values({
      companyId,
      name: "Operations",
      nameAr: "\u0627\u0644\u0639\u0645\u0644\u064A\u0627\u062A",
      code: "OPS",
      description: "Core operational logistics and branch management",
      isDemo: true
    }).returning();
    opsDept = inserted;
  }
  if (!engDept) {
    const [inserted] = await db.insert(departments3).values({
      companyId,
      name: "Engineering & IT",
      nameAr: "\u0627\u0644\u0647\u0646\u062F\u0633\u0629 \u0648\u062A\u0642\u0646\u064A\u0629 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A",
      code: "ENG",
      description: "Software engineering, systems, and infrastructure",
      isDemo: true
    }).returning();
    engDept = inserted;
  }
  if (!hrDept) {
    const [inserted] = await db.insert(departments3).values({
      companyId,
      name: "People & HR",
      nameAr: "\u0627\u0644\u0645\u0648\u0627\u0631\u062F \u0627\u0644\u0628\u0634\u0631\u064A\u0629",
      code: "HR",
      description: "Talent, payroll, and compliance",
      isDemo: true
    }).returning();
    hrDept = inserted;
  }
  const existingPos = await db.select().from(positions3).where(eq3(positions3.companyId, companyId));
  let posEng = existingPos[0];
  let posOps = existingPos[1];
  let posHr = existingPos[2];
  if (existingPos.length === 0) {
    const insertedPos = await db.insert(positions3).values([
      { companyId, departmentId: engDept.id, title: "Software Team Lead", titleAr: "\u0642\u0627\u0626\u062F \u0641\u0631\u064A\u0642 \u0627\u0644\u0628\u0631\u0645\u062C\u0629", level: "Lead", isDemo: true },
      { companyId, departmentId: opsDept.id, title: "Operations Specialist", titleAr: "\u0623\u062E\u0635\u0627\u0626\u064A \u0639\u0645\u0644\u064A\u0627\u062A", level: "Senior", isDemo: true },
      { companyId, departmentId: hrDept.id, title: "HR Business Partner", titleAr: "\u0634\u0631\u064A\u0643 \u0623\u0639\u0645\u0627\u0644 \u0627\u0644\u0645\u0648\u0627\u0631\u062F \u0627\u0644\u0628\u0634\u0631\u064A\u0629", level: "Manager", isDemo: true },
      { companyId, departmentId: engDept.id, title: "Systems Engineer", titleAr: "\u0645\u0647\u0646\u062F\u0633 \u0623\u0646\u0638\u0645\u0629", level: "Mid", isDemo: true }
    ]).returning();
    posEng = insertedPos[0];
    posOps = insertedPos[1];
    posHr = insertedPos[2];
  }
  const existingShifts = await db.select().from(shifts3).where(eq3(shifts3.companyId, companyId));
  let morningShift = existingShifts[0];
  let eveningShift = existingShifts[1];
  let nightShift = existingShifts[2];
  if (!morningShift) {
    const [s] = await db.insert(shifts3).values({
      companyId,
      name: "Morning Shift",
      nameAr: "\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u0627\u0644\u0635\u0628\u0627\u062D\u064A\u0629",
      shiftType: "FIXED",
      startTime: "09:00",
      endTime: "17:00",
      isOvernight: false,
      breakMinutes: 60,
      graceMinutes: 15,
      expectedHours: "7.00",
      overtimeEnabled: true,
      overtimeStartAfterMinutes: 30,
      applicableDays: [0, 1, 2, 3, 4],
      color: "#2563EB",
      isDemo: true
    }).returning();
    morningShift = s;
  }
  if (!eveningShift) {
    const [s] = await db.insert(shifts3).values({
      companyId,
      name: "Evening Shift",
      nameAr: "\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u0627\u0644\u0645\u0633\u0627\u0626\u064A\u0629",
      shiftType: "FIXED",
      startTime: "14:00",
      endTime: "22:00",
      isOvernight: false,
      breakMinutes: 45,
      graceMinutes: 15,
      expectedHours: "7.25",
      overtimeEnabled: true,
      overtimeStartAfterMinutes: 30,
      applicableDays: [0, 1, 2, 3, 4],
      color: "#7C3AED",
      isDemo: true
    }).returning();
    eveningShift = s;
  }
  if (!nightShift) {
    const [s] = await db.insert(shifts3).values({
      companyId,
      name: "Night Shift",
      nameAr: "\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u0627\u0644\u0644\u064A\u0644\u064A\u0629",
      shiftType: "ROTATING",
      startTime: "22:00",
      endTime: "06:00",
      isOvernight: true,
      breakMinutes: 45,
      graceMinutes: 15,
      expectedHours: "7.25",
      overtimeEnabled: true,
      overtimeStartAfterMinutes: 30,
      applicableDays: [0, 1, 2, 3, 4],
      color: "#0F172A",
      isDemo: true
    }).returning();
    nightShift = s;
  }
  const existingEmps = await db.select().from(employees3).where(eq3(employees3.companyId, companyId));
  if (existingEmps.length > 0) return;
  const demoPinHash = hashSecret("1234");
  const demoEmployeesData = [
    {
      employeeCode: "VIV-1001",
      fullName: "Nadia El-Masry",
      fullNameAr: "\u0646\u0627\u062F\u064A\u0629 \u0627\u0644\u0645\u0635\u0631\u064A",
      phone: "+20 100 234 5601",
      email: "nadia.elmasry@vivamus.example",
      departmentId: hrDept.id,
      positionId: posHr.id,
      hireDate: "2024-01-15",
      avatarUrl: "/src/assets/images/avatar_admin_director_1797430068297.jpg",
      role: "HR_MANAGER",
      shiftId: morningShift.id
    },
    {
      employeeCode: "VIV-1002",
      fullName: "Karim Mansour",
      fullNameAr: "\u0643\u0631\u064A\u0645 \u0645\u0646\u0635\u0648\u0631",
      phone: "+20 100 234 5602",
      email: "karim.mansour@vivamus.example",
      departmentId: opsDept.id,
      positionId: posOps.id,
      hireDate: "2024-03-01",
      avatarUrl: "/src/assets/images/avatar_employee_male_1797430067015.jpg",
      role: "SUPERVISOR",
      shiftId: morningShift.id
    },
    {
      employeeCode: "VIV-1003",
      fullName: "Salma Hassan",
      fullNameAr: "\u0633\u0644\u0645\u0649 \u062D\u0633\u0646",
      phone: "+20 100 234 5603",
      email: "salma.hassan@vivamus.example",
      departmentId: engDept.id,
      positionId: posEng.id,
      hireDate: "2024-05-12",
      avatarUrl: "/src/assets/images/avatar_employee_female_1797430066541.jpg",
      role: "EMPLOYEE",
      shiftId: morningShift.id
    },
    {
      employeeCode: "VIV-1004",
      fullName: "Omar Farouk",
      fullNameAr: "\u0639\u0645\u0631 \u0641\u0627\u0631\u0648\u0642",
      phone: "+20 100 234 5604",
      email: "omar.farouk@vivamus.example",
      departmentId: engDept.id,
      positionId: posEng.id,
      hireDate: "2025-01-10",
      avatarUrl: null,
      role: "EMPLOYEE",
      shiftId: eveningShift.id
    },
    {
      employeeCode: "VIV-1005",
      fullName: "Youssef Nabil",
      fullNameAr: "\u064A\u0648\u0633\u0641 \u0646\u0628\u064A\u0644",
      phone: "+20 100 234 5605",
      email: "youssef.nabil@vivamus.example",
      departmentId: opsDept.id,
      positionId: posOps.id,
      hireDate: "2025-04-01",
      avatarUrl: null,
      role: "EMPLOYEE",
      shiftId: nightShift.id
    },
    {
      employeeCode: "VIV-1006",
      fullName: "Mariam Adel",
      fullNameAr: "\u0645\u0631\u064A\u0645 \u0639\u0627\u062F\u0644",
      phone: "+20 100 234 5606",
      email: "mariam.adel@vivamus.example",
      departmentId: opsDept.id,
      positionId: posOps.id,
      hireDate: "2025-06-15",
      avatarUrl: null,
      role: "EMPLOYEE",
      shiftId: morningShift.id
    }
  ];
  const allLeaveTypes = await db.select().from(leaveTypes3).where(eq3(leaveTypes3.companyId, companyId));
  const annualType = allLeaveTypes.find((lt) => lt.code === "ANNUAL") ?? allLeaveTypes[0];
  const currentYear = Number(getZonedDateParts(/* @__PURE__ */ new Date(), timeZone).dateStr.slice(0, 4));
  const todayStr = getZonedDateParts(/* @__PURE__ */ new Date(), timeZone).dateStr;
  const createdEmployees = [];
  for (const emp of demoEmployeesData) {
    const [insertedEmp] = await db.insert(employees3).values({
      companyId,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      fullNameAr: emp.fullNameAr,
      phone: emp.phone,
      email: emp.email,
      departmentId: emp.departmentId,
      positionId: emp.positionId,
      employmentType: "FULL_TIME",
      hireDate: emp.hireDate,
      status: "ACTIVE",
      pinHash: demoPinHash,
      weeklyWorkingDays: [0, 1, 2, 3, 4],
      avatarUrl: emp.avatarUrl,
      notes: "Sample demo employee (PIN: 1234)",
      isDemo: true
    }).returning();
    createdEmployees.push({ id: insertedEmp.id, code: emp.employeeCode, shiftId: emp.shiftId });
    await db.insert(users3).values({
      uid: `emp:${companyId}:${emp.employeeCode}`,
      companyId,
      email: emp.email,
      displayName: emp.fullName,
      role: emp.role,
      passwordHash: demoPinHash,
      employeeId: insertedEmp.id,
      supervisorDepartmentId: emp.role === "SUPERVISOR" ? emp.departmentId : null,
      avatarUrl: emp.avatarUrl,
      isActive: true
    }).onConflictDoNothing();
    await db.insert(shiftAssignments3).values({
      companyId,
      employeeId: insertedEmp.id,
      shiftId: emp.shiftId,
      effectiveFrom: emp.hireDate,
      isTemporary: false,
      assignedByUserId: adminUserId
    });
    for (const lt of allLeaveTypes) {
      await db.insert(leaveBalances3).values({
        companyId,
        employeeId: insertedEmp.id,
        leaveTypeId: lt.id,
        year: currentYear,
        initialDays: String(lt.defaultAnnualDays),
        accumulatedDays: "0.00",
        usedDays: "0.00"
      });
    }
  }
  for (let offset = -7; offset <= 0; offset++) {
    const dStr = addDaysToDateStr(todayStr, offset);
    const dow = (/* @__PURE__ */ new Date(`${dStr}T12:00:00Z`)).getUTCDay();
    if (dow === 5 || dow === 6) continue;
    for (let i = 0; i < createdEmployees.length; i++) {
      const emp = createdEmployees[i];
      const isToday = offset === 0;
      if (isToday && i === 5) {
        continue;
      }
      const isEvening = emp.code === "VIV-1004";
      const isNight = emp.code === "VIV-1005";
      const startTime = isNight ? "22:00" : isEvening ? "14:00" : "09:00";
      const lateMin = i === 2 && offset % 2 === 0 ? 22 : i === 3 && offset === -2 ? 10 : 0;
      const checkInBase = zonedDateTimeToUtc(dStr, startTime, timeZone);
      const checkInAt = new Date(checkInBase.getTime() + (lateMin > 0 ? (15 + lateMin) * 6e4 : -4 * 6e4));
      let checkOutAt = null;
      let status = lateMin > 0 ? "LATE" : "PRESENT";
      let workedMinutes = 0;
      let overtimeMinutes = 0;
      if (!isToday || i < 2) {
        const durationMin = i === 1 && offset === -1 ? 570 : 485;
        checkOutAt = new Date(checkInAt.getTime() + durationMin * 6e4);
        workedMinutes = durationMin - 60;
        overtimeMinutes = i === 1 && offset === -1 ? 60 : 0;
        if (overtimeMinutes > 0 && lateMin === 0) status = "OVERTIME";
      } else {
        status = lateMin > 0 ? "LATE" : "INCOMPLETE";
      }
      const [rec] = await db.insert(attendanceRecords3).values({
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
        syncSource: "ONLINE",
        isDemo: true
      }).returning();
      if (rec) {
        await db.insert(attendanceEvents3).values({
          companyId,
          attendanceRecordId: rec.id,
          employeeId: emp.id,
          eventType: "CHECK_IN",
          eventTime: checkInAt,
          deviceInfo: "Vivamus HQ Terminal 01"
        });
      }
    }
  }
  await db.insert(holidays3).values([
    {
      companyId,
      name: "New Year Official Holiday",
      nameAr: "\u0639\u0637\u0644\u0629 \u0631\u0623\u0633 \u0627\u0644\u0633\u0646\u0629 \u0627\u0644\u0645\u064A\u0644\u0627\u062F\u064A\u0629",
      holidayDate: `${currentYear + 1}-01-01`,
      holidayType: "OFFICIAL",
      isRecurring: true,
      isDemo: true
    },
    {
      companyId,
      name: "Company Foundation Day",
      nameAr: "\u064A\u0648\u0645 \u062A\u0623\u0633\u064A\u0633 \u0627\u0644\u0634\u0631\u0643\u0629",
      holidayDate: addDaysToDateStr(todayStr, 14),
      holidayType: "COMPANY",
      isRecurring: false,
      isDemo: true
    }
  ]);
  if (annualType && createdEmployees[2]) {
    await db.insert(leaveRequests3).values({
      companyId,
      employeeId: createdEmployees[2].id,
      leaveTypeId: annualType.id,
      startDate: addDaysToDateStr(todayStr, 5),
      endDate: addDaysToDateStr(todayStr, 7),
      totalDays: "3.00",
      reason: "Scheduled family travel",
      status: "PENDING",
      isDemo: true
    });
  }
  if (createdEmployees[3]) {
    await db.insert(permissionRequests3).values({
      companyId,
      employeeId: createdEmployees[3].id,
      permissionDate: addDaysToDateStr(todayStr, 1),
      permissionType: "MEDICAL",
      startTime: "14:00",
      endTime: "15:30",
      durationMinutes: 90,
      reason: "Dental follow-up appointment",
      status: "PENDING",
      isDemo: true
    });
  }
  await db.update(companies3).set({ isDemoData: true }).where(eq3(companies3.id, companyId));
}
async function purgeDemoData(companyId) {
  await db.delete(attendanceRecords3).where(and2(eq3(attendanceRecords3.companyId, companyId), eq3(attendanceRecords3.isDemo, true)));
  await db.delete(leaveRequests3).where(and2(eq3(leaveRequests3.companyId, companyId), eq3(leaveRequests3.isDemo, true)));
  await db.delete(permissionRequests3).where(and2(eq3(permissionRequests3.companyId, companyId), eq3(permissionRequests3.isDemo, true)));
  await db.delete(holidays3).where(and2(eq3(holidays3.companyId, companyId), eq3(holidays3.isDemo, true)));
  await db.delete(employees3).where(and2(eq3(employees3.companyId, companyId), eq3(employees3.isDemo, true)));
  await db.delete(shifts3).where(and2(eq3(shifts3.companyId, companyId), eq3(shifts3.isDemo, true)));
  await db.delete(positions3).where(and2(eq3(positions3.companyId, companyId), eq3(positions3.isDemo, true)));
  await db.delete(departments3).where(and2(eq3(departments3.companyId, companyId), eq3(departments3.isDemo, true)));
  await db.update(companies3).set({ isDemoData: false }).where(eq3(companies3.id, companyId));
}

// src/server/licensing.ts
import crypto3 from "node:crypto";
import os2 from "node:os";
import { eq as eq4 } from "drizzle-orm";
function normalizePemKey(raw) {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.includes("BEGIN PUBLIC KEY") || trimmed.includes("BEGIN PRIVATE KEY")) {
    return trimmed.replace(/\\n/g, "\n");
  }
  try {
    const decoded = Buffer.from(trimmed, "base64").toString("utf8");
    if (decoded.includes("BEGIN PUBLIC KEY") || decoded.includes("BEGIN PRIVATE KEY")) {
      return decoded;
    }
  } catch {
  }
  return null;
}
function maskLicenseKey(key) {
  if (!key) return null;
  if (key.length <= 16) return key;
  return `${key.slice(0, 10)}...${key.slice(-6)}`;
}
function generateStandaloneLicenseKey(companyId, deviceId) {
  const digest = crypto3.createHash("sha256").update(`vivamus-standalone:${companyId}:${deviceId}`).digest("hex").slice(0, 8).toUpperCase();
  return `VIV-LOCAL-${deviceId}-${digest}`;
}
function verifyOfflineSignedLicense(licenseKey, currentDeviceId, employeeCount, publicKeyOverride) {
  const parts = licenseKey.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "VIV1" || !parts[1] || !parts[2]) {
    return {
      valid: false,
      mode: "OFFLINE_SIGNED",
      status: "INVALID",
      tier: "ENTERPRISE",
      deviceId: currentDeviceId,
      licenseKeyMasked: maskLicenseKey(licenseKey),
      expiresAt: null,
      maxEmployees: null,
      offlineReady: true,
      message: "Malformed offline license key format (expected VIV1.<payload>.<signature>)."
    };
  }
  const publicKeyPem = normalizePemKey(publicKeyOverride ?? process.env["LICENSE_PUBLIC_KEY"]);
  if (!publicKeyPem) {
    return {
      valid: false,
      mode: "OFFLINE_SIGNED",
      status: "INVALID",
      tier: "ENTERPRISE",
      deviceId: currentDeviceId,
      licenseKeyMasked: maskLicenseKey(licenseKey),
      expiresAt: null,
      maxEmployees: null,
      offlineReady: true,
      message: "Signed license verification requires LICENSE_PUBLIC_KEY, or switch to Local Standalone mode."
    };
  }
  try {
    const [, encodedPayload, encodedSig] = parts;
    const isSigValid = crypto3.verify(
      null,
      Buffer.from(encodedPayload, "utf8"),
      publicKeyPem,
      Buffer.from(encodedSig, "base64url")
    );
    if (!isSigValid) {
      return {
        valid: false,
        mode: "OFFLINE_SIGNED",
        status: "INVALID",
        tier: "ENTERPRISE",
        deviceId: currentDeviceId,
        licenseKeyMasked: maskLicenseKey(licenseKey),
        expiresAt: null,
        maxEmployees: null,
        offlineReady: true,
        message: "Invalid offline license cryptographic signature."
      };
    }
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    );
    if (payload.deviceId && payload.deviceId !== currentDeviceId) {
      return {
        valid: false,
        mode: "OFFLINE_SIGNED",
        status: "DEVICE_MISMATCH",
        tier: payload.tier || "ENTERPRISE",
        deviceId: currentDeviceId,
        licenseKeyMasked: maskLicenseKey(licenseKey),
        expiresAt: payload.expiresAt ?? null,
        maxEmployees: payload.maxEmployees ?? null,
        offlineReady: true,
        message: `License is bound to device ${payload.deviceId}, current device is ${currentDeviceId}.`
      };
    }
    if (payload.expiresAt && new Date(payload.expiresAt).getTime() < Date.now()) {
      return {
        valid: false,
        mode: "OFFLINE_SIGNED",
        status: "EXPIRED",
        tier: payload.tier || "ENTERPRISE",
        deviceId: currentDeviceId,
        licenseKeyMasked: maskLicenseKey(licenseKey),
        expiresAt: payload.expiresAt,
        maxEmployees: payload.maxEmployees ?? null,
        offlineReady: true,
        message: `Offline license expired on ${payload.expiresAt.slice(0, 10)}.`
      };
    }
    if (typeof payload.maxEmployees === "number" && payload.maxEmployees > 0 && employeeCount > payload.maxEmployees) {
      return {
        valid: false,
        mode: "OFFLINE_SIGNED",
        status: "SEAT_LIMIT_EXCEEDED",
        tier: payload.tier || "ENTERPRISE",
        deviceId: currentDeviceId,
        licenseKeyMasked: maskLicenseKey(licenseKey),
        expiresAt: payload.expiresAt ?? null,
        maxEmployees: payload.maxEmployees,
        offlineReady: true,
        message: `Active employees (${employeeCount}) exceed licensed seat limit (${payload.maxEmployees}).`
      };
    }
    return {
      valid: true,
      mode: "OFFLINE_SIGNED",
      status: "ACTIVE",
      tier: payload.tier || "ENTERPRISE",
      deviceId: currentDeviceId,
      licenseKeyMasked: maskLicenseKey(licenseKey),
      expiresAt: payload.expiresAt ?? null,
      maxEmployees: payload.maxEmployees ?? null,
      offlineReady: true,
      message: "Verified offline signed license certificate."
    };
  } catch {
    return {
      valid: false,
      mode: "OFFLINE_SIGNED",
      status: "INVALID",
      tier: "ENTERPRISE",
      deviceId: currentDeviceId,
      licenseKeyMasked: maskLicenseKey(licenseKey),
      expiresAt: null,
      maxEmployees: null,
      offlineReady: true,
      message: "Corrupted offline license payload."
    };
  }
}
async function getOrCreateInstallationDeviceId() {
  const existing = await db.select().from(systemConfig3).where(eq4(systemConfig3.key, "installation_device_id")).limit(1);
  const existingVal = existing[0]?.value;
  if (existingVal?.deviceId) {
    return existingVal.deviceId;
  }
  const hostFingerprint = crypto3.createHash("sha256").update(`${os2.hostname()}|${os2.platform()}|${os2.arch()}|${os2.cpus()[0]?.model ?? "cpu"}`).digest("hex").slice(0, 8).toUpperCase();
  const instanceNonce = crypto3.randomBytes(2).toString("hex").toUpperCase();
  const deviceId = `PC-${hostFingerprint}-${instanceNonce}`;
  try {
    await db.insert(systemConfig3).values({
      key: "installation_device_id",
      value: { deviceId },
      description: "Persistent single-PC installation identifier for offline license binding"
    });
  } catch {
    const retry = await db.select().from(systemConfig3).where(eq4(systemConfig3.key, "installation_device_id")).limit(1);
    const retryVal = retry[0]?.value;
    if (retryVal?.deviceId) return retryVal.deviceId;
  }
  return deviceId;
}
async function validateCompanyLicense(company, employeeCount = 0) {
  const deviceId = await getOrCreateInstallationDeviceId();
  const licenseServerUrl = process.env["LICENSE_SERVER_URL"]?.trim();
  const licenseServerConfigured = Boolean(licenseServerUrl);
  const key = company.licenseKey?.trim() || null;
  if (key?.startsWith("VIV1.")) {
    const signedResult = verifyOfflineSignedLicense(key, deviceId, employeeCount);
    return {
      ...signedResult,
      licenseServerConfigured
    };
  }
  if (licenseServerUrl && key && !key.startsWith("VIV-LOCAL-")) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3e3);
      const response = await fetch(`${licenseServerUrl.replace(/\/$/, "")}/api/licenses/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licenseKey: key, deviceId, employeeCount }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (response.ok) {
        const body = await response.json();
        return {
          valid: Boolean(body.valid),
          mode: "ONLINE_SERVER",
          status: body.status ?? (body.valid ? "ACTIVE" : "INVALID"),
          tier: body.tier ?? company.subscriptionTier ?? "ENTERPRISE",
          deviceId,
          licenseKeyMasked: maskLicenseKey(key),
          expiresAt: body.expiresAt ?? null,
          maxEmployees: body.maxEmployees ?? null,
          offlineReady: true,
          licenseServerConfigured: true,
          message: body.message ?? "Validated via configured license server."
        };
      }
    } catch {
    }
  }
  const standaloneKey = key && key.startsWith("VIV-LOCAL-") ? key : generateStandaloneLicenseKey(company.id, deviceId);
  return {
    valid: true,
    mode: "OFFLINE_STANDALONE",
    status: "ACTIVE",
    tier: company.subscriptionTier || "ENTERPRISE",
    deviceId,
    licenseKeyMasked: maskLicenseKey(standaloneKey),
    expiresAt: company.trialEndsAt ? company.trialEndsAt.toISOString() : null,
    maxEmployees: null,
    offlineReady: true,
    licenseServerConfigured,
    message: "Standalone single-PC offline license active (no external server required)."
  };
}

// src/server/geofence.ts
import { eq as eq5 } from "drizzle-orm";
var DEFAULT_GEOFENCE_POLICY = {
  enabled: false,
  enforceStrict: false,
  centerLat: null,
  centerLng: null,
  radiusMeters: 200,
  maxAccuracyMeters: 250,
  allowKioskWithoutGps: true
};
function policyKey(companyId) {
  return `geofence_policy_${companyId}`;
}
function calculateHaversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => deg * Math.PI / 180;
  const R = 6371e3;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}
async function getGeofencePolicy(companyId) {
  const [row] = await db.select().from(systemConfig3).where(eq5(systemConfig3.key, policyKey(companyId))).limit(1);
  if (!row || !row.value || typeof row.value !== "object") {
    return { ...DEFAULT_GEOFENCE_POLICY };
  }
  const v = row.value;
  return {
    enabled: Boolean(v.enabled),
    enforceStrict: Boolean(v.enforceStrict),
    centerLat: typeof v.centerLat === "number" && Number.isFinite(v.centerLat) ? v.centerLat : null,
    centerLng: typeof v.centerLng === "number" && Number.isFinite(v.centerLng) ? v.centerLng : null,
    radiusMeters: typeof v.radiusMeters === "number" && Number.isFinite(v.radiusMeters) && v.radiusMeters >= 20 ? Math.min(5e4, Math.round(v.radiusMeters)) : DEFAULT_GEOFENCE_POLICY.radiusMeters,
    maxAccuracyMeters: typeof v.maxAccuracyMeters === "number" && Number.isFinite(v.maxAccuracyMeters) && v.maxAccuracyMeters >= 10 ? Math.min(1e4, Math.round(v.maxAccuracyMeters)) : DEFAULT_GEOFENCE_POLICY.maxAccuracyMeters,
    allowKioskWithoutGps: v.allowKioskWithoutGps !== false,
    updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : void 0
  };
}
async function saveGeofencePolicy(companyId, policy) {
  const normalized = {
    enabled: Boolean(policy.enabled),
    enforceStrict: Boolean(policy.enforceStrict),
    centerLat: typeof policy.centerLat === "number" && Number.isFinite(policy.centerLat) ? Number(policy.centerLat.toFixed(6)) : null,
    centerLng: typeof policy.centerLng === "number" && Number.isFinite(policy.centerLng) ? Number(policy.centerLng.toFixed(6)) : null,
    radiusMeters: Math.max(20, Math.min(5e4, Math.round(policy.radiusMeters || 200))),
    maxAccuracyMeters: Math.max(10, Math.min(1e4, Math.round(policy.maxAccuracyMeters || 250))),
    allowKioskWithoutGps: policy.allowKioskWithoutGps !== false,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const key = policyKey(companyId);
  const existing = await db.select().from(systemConfig3).where(eq5(systemConfig3.key, key)).limit(1);
  if (existing[0]) {
    await db.update(systemConfig3).set({ value: normalized, updatedAt: /* @__PURE__ */ new Date() }).where(eq5(systemConfig3.key, key));
  } else {
    await db.insert(systemConfig3).values({
      key,
      value: normalized
    });
  }
  return normalized;
}
function evaluateGeofence(policy, coords, options) {
  if (!policy.enabled || policy.centerLat === null || policy.centerLng === null) {
    return {
      checked: false,
      allowed: true,
      status: "DISABLED",
      distanceMeters: null
    };
  }
  const hasCoords = coords && typeof coords.latitude === "number" && Number.isFinite(coords.latitude) && typeof coords.longitude === "number" && Number.isFinite(coords.longitude) && coords.latitude >= -90 && coords.latitude <= 90 && coords.longitude >= -180 && coords.longitude <= 180;
  if (!hasCoords) {
    if (options?.isKiosk && policy.allowKioskWithoutGps) {
      return {
        checked: false,
        allowed: true,
        status: "SKIPPED_KIOSK",
        distanceMeters: null
      };
    }
    if (policy.enforceStrict) {
      return {
        checked: true,
        allowed: false,
        status: "UNAVAILABLE",
        distanceMeters: null,
        errorMessage: "Office GPS geofence requires location permission on HTTPS."
      };
    }
    return {
      checked: true,
      allowed: true,
      status: "UNAVAILABLE",
      distanceMeters: null,
      flagNote: "[GEOFENCE_UNAVAILABLE] Punch recorded without browser GPS coordinates."
    };
  }
  const distanceMeters = calculateHaversineMeters(
    coords.latitude,
    coords.longitude,
    policy.centerLat,
    policy.centerLng
  );
  const accuracy = typeof coords.accuracyMeters === "number" && Number.isFinite(coords.accuracyMeters) && coords.accuracyMeters > 0 ? Math.round(coords.accuracyMeters) : null;
  if (accuracy !== null && accuracy > policy.maxAccuracyMeters && distanceMeters > policy.radiusMeters) {
    if (policy.enforceStrict) {
      return {
        checked: true,
        allowed: false,
        status: "LOW_ACCURACY",
        distanceMeters,
        errorMessage: `GPS accuracy (${accuracy}m) exceeds maximum threshold (${policy.maxAccuracyMeters}m) and reported ${distanceMeters}m from office.`
      };
    }
    return {
      checked: true,
      allowed: true,
      status: "LOW_ACCURACY",
      distanceMeters,
      flagNote: `[GEOFENCE_LOW_ACCURACY] Distance ${distanceMeters}m with \xB1${accuracy}m accuracy.`
    };
  }
  if (distanceMeters > policy.radiusMeters) {
    if (policy.enforceStrict) {
      return {
        checked: true,
        allowed: false,
        status: "OUT_OF_RANGE",
        distanceMeters,
        errorMessage: `Outside office geofence (${distanceMeters}m away; allowed radius ${policy.radiusMeters}m).`
      };
    }
    return {
      checked: true,
      allowed: true,
      status: "OUT_OF_RANGE",
      distanceMeters,
      flagNote: `[GEOFENCE_OUT_OF_RANGE] Recorded ${distanceMeters}m from office (radius ${policy.radiusMeters}m).`
    };
  }
  return {
    checked: true,
    allowed: true,
    status: "INSIDE",
    distanceMeters
  };
}

// src/server/routes/authAndSetup.ts
var authAndSetupRouter = Router();
var loginIpLimiter = createIpRateLimiter({ keyPrefix: "login", maxRequests: 30, windowMs: 5 * 60 * 1e3 });
var kioskIpLimiter = createIpRateLimiter({ keyPrefix: "kiosk", maxRequests: 45, windowMs: 5 * 60 * 1e3 });
var setupInitMutex = Promise.resolve();
function runSerializedSetup(fn) {
  const next = setupInitMutex.then(fn, fn);
  setupInitMutex = next.catch(() => void 0);
  return next;
}
function isUniqueConstraintError(err) {
  if (!err || typeof err !== "object") return false;
  const msg = err.message ?? "";
  const code = err.code ?? "";
  return code === "23505" || code === "SQLITE_CONSTRAINT_UNIQUE" || msg.includes("UNIQUE constraint failed") || msg.includes("duplicate key value");
}
authAndSetupRouter.get("/health", async (_req, res) => {
  try {
    await db.select({ id: companies3.id }).from(companies3).limit(1);
    const backup = getBackupStatusSummary();
    res.json({
      status: "ok",
      database: "connected",
      databaseEngine: isSqliteMode ? "sqlite" : "postgresql",
      httpsEnabled: Boolean(process.env["HTTPS_CERT_PATH"] && process.env["HTTPS_KEY_PATH"]),
      lanPublicUrl: process.env["LAN_PUBLIC_URL"] || null,
      uptimeSeconds: Math.round(process.uptime()),
      backupSummary: {
        totalBackups: backup.totalBackups,
        latestBackupAt: backup.latestBackup?.createdAt ?? null,
        latestIntegrityOk: backup.latestBackup?.integrityOk ?? null,
        lastAutoBackupError: backup.lastAutoBackupError
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (err) {
    console.error("Health check failed:", err instanceof Error ? err.message : "db error");
    res.status(503).json({ status: "degraded", database: "disconnected" });
  }
});
authAndSetupRouter.get("/setup/status", async (_req, res) => {
  try {
    const companyList = await db.select({
      id: companies3.id,
      setupCompleted: companies3.setupCompleted
    }).from(companies3);
    const adminList = await db.select({ id: users3.id }).from(users3).where(eq6(users3.role, "SUPER_ADMIN")).limit(1);
    const anyCompleted = companyList.some((c) => c.setupCompleted) || adminList.length > 0;
    res.json({
      needsSetup: !anyCompleted,
      databaseEngine: isSqliteMode ? "sqlite" : "postgresql",
      googleSsoEnabled: isGoogleSsoEnabled()
    });
  } catch (err) {
    console.error("Setup status error:", err instanceof Error ? err.message : "error");
    res.status(500).json({ error: "Unable to check system setup status" });
  }
});
var initializeSchema = z.object({
  companyName: z.string().min(2).max(120),
  companyNameAr: z.string().max(120).optional(),
  companyEmail: z.string().email().optional().or(z.literal("")),
  companyPhone: z.string().max(40).optional(),
  companyAddress: z.string().max(240).optional(),
  timezone: z.string().min(3).max(80).default("Africa/Cairo"),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1),
  standardDailyHours: z.number().min(1).max(16).default(8),
  defaultGraceMinutes: z.number().int().min(0).max(120).default(15),
  defaultBreakMinutes: z.number().int().min(0).max(180).default(60),
  adminName: z.string().min(2).max(120),
  adminEmail: z.string().email(),
  adminPassword: z.string().min(6).max(100),
  departmentName: z.string().min(2).max(100),
  departmentNameAr: z.string().max(100).optional(),
  departmentCode: z.string().min(2).max(20).default("GEN"),
  shiftName: z.string().min(2).max(100),
  shiftNameAr: z.string().max(100).optional(),
  shiftStartTime: z.string().regex(/^\d{2}:\d{2}$/),
  shiftEndTime: z.string().regex(/^\d{2}:\d{2}$/),
  loadDemoData: z.boolean().default(true)
});
authAndSetupRouter.post("/setup/initialize", async (req, res) => {
  try {
    const parsed = initializeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid setup payload", details: parsed.error.flatten() });
      return;
    }
    const result = await runSerializedSetup(async () => {
      const existingCompanies = await db.select({ id: companies3.id, setupCompleted: companies3.setupCompleted }).from(companies3).limit(1);
      const existingAdmins = await db.select({ id: users3.id }).from(users3).where(eq6(users3.role, "SUPER_ADMIN")).limit(1);
      const alreadyInitialized = existingCompanies.length > 0 || existingAdmins.length > 0;
      let actorAdminId = null;
      let actorAdminName = parsed.data.adminName;
      if (alreadyInitialized) {
        const authResult = await authenticateRequest(req);
        if (!authResult.ok) {
          return {
            status: authResult.status,
            body: { error: authResult.error }
          };
        }
        if (authResult.auth.role !== "SUPER_ADMIN") {
          await recordAudit({
            companyId: authResult.auth.companyId,
            actorUserId: authResult.auth.userId,
            actorName: authResult.auth.displayName,
            action: "SETUP_INITIALIZE_DENIED",
            entityType: "company",
            entityId: "setup",
            reason: `Role ${authResult.auth.role} attempted company setup initialization`,
            ipAddress: req.ip
          });
          return {
            status: 403,
            body: { error: "Forbidden: Only an authenticated Super Admin can initialize another company." }
          };
        }
        actorAdminId = authResult.auth.userId;
        actorAdminName = authResult.auth.displayName;
      }
      const d = parsed.data;
      const normalizedAdminEmail = d.adminEmail.trim().toLowerCase();
      const existingEmailUser = await db.select({ id: users3.id, role: users3.role }).from(users3).where(eq6(users3.email, normalizedAdminEmail)).limit(1);
      if (existingEmailUser[0]) {
        return {
          status: 409,
          body: { error: "An account with this administrator email already exists" }
        };
      }
      const baseSlug = d.companyName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "vivamus";
      const slug = `${baseSlug}-${Date.now().toString(36)}`;
      const createdData = await runInDbTransaction(async () => {
        const [company2] = await db.insert(companies3).values({
          name: d.companyName,
          nameAr: d.companyNameAr || d.companyName,
          slug,
          email: d.companyEmail || normalizedAdminEmail,
          phone: d.companyPhone || null,
          address: d.companyAddress || null,
          timezone: d.timezone,
          subscriptionTier: "ENTERPRISE",
          licenseStatus: "ACTIVE",
          setupCompleted: true,
          isDemoData: d.loadDemoData
        }).returning();
        if (!company2) {
          throw new Error("COMPANY_INSERT_FAILED");
        }
        const deviceId = await getOrCreateInstallationDeviceId();
        const standaloneKey = generateStandaloneLicenseKey(company2.id, deviceId);
        await db.update(companies3).set({ licenseKey: standaloneKey, licenseStatus: "ACTIVE" }).where(eq6(companies3.id, company2.id));
        await db.insert(companySettings3).values({
          companyId: company2.id,
          workingDays: d.workingDays,
          standardDailyHours: d.standardDailyHours.toFixed(2),
          defaultGraceMinutes: d.defaultGraceMinutes,
          defaultBreakMinutes: d.defaultBreakMinutes
        });
        await ensureDefaultLeaveTypes(company2.id);
        const [dept2] = await db.insert(departments3).values({
          companyId: company2.id,
          name: d.departmentName,
          nameAr: d.departmentNameAr || d.departmentName,
          code: d.departmentCode.toUpperCase(),
          isDemo: false
        }).returning();
        const isOvernight = d.shiftEndTime <= d.shiftStartTime;
        await db.insert(shifts3).values({
          companyId: company2.id,
          name: d.shiftName,
          nameAr: d.shiftNameAr || d.shiftName,
          shiftType: "FIXED",
          startTime: d.shiftStartTime,
          endTime: d.shiftEndTime,
          isOvernight,
          breakMinutes: d.defaultBreakMinutes,
          graceMinutes: d.defaultGraceMinutes,
          expectedHours: d.standardDailyHours.toFixed(2),
          applicableDays: d.workingDays,
          color: "#2563EB",
          isDemo: false
        });
        const [adminUser2] = await db.insert(users3).values({
          uid: `admin:${company2.id}:${Date.now()}`,
          companyId: company2.id,
          email: normalizedAdminEmail,
          displayName: d.adminName,
          role: "SUPER_ADMIN",
          passwordHash: hashSecret(d.adminPassword),
          isActive: true
        }).returning();
        return { company: company2, dept: dept2, adminUser: adminUser2 };
      });
      const { company, dept, adminUser } = createdData;
      if (d.loadDemoData && adminUser) {
        await seedVivamusDemoData(company.id, adminUser.id, d.timezone);
      }
      await recordAudit({
        companyId: company.id,
        actorUserId: actorAdminId ?? adminUser?.id ?? null,
        actorName: actorAdminName,
        action: "COMPANY_INITIALIZED",
        entityType: "company",
        entityId: company.id,
        newValues: { name: company.name, timezone: company.timezone, department: dept?.name },
        ipAddress: req.ip
      });
      const token = adminUser ? signSessionToken({
        userId: adminUser.id,
        uid: adminUser.uid,
        companyId: company.id,
        role: adminUser.role,
        employeeId: adminUser.employeeId
      }) : null;
      return {
        status: 201,
        token,
        body: {
          company,
          token,
          user: adminUser ? {
            id: adminUser.id,
            email: adminUser.email,
            displayName: adminUser.displayName,
            role: adminUser.role,
            companyId: company.id
          } : null
        }
      };
    });
    if ("token" in result && result.token && result.status === 201) {
      setSessionCookie(req, res, result.token);
    }
    res.status(result.status).json(result.body);
  } catch (err) {
    console.error("Setup initialization error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Setup initialization failed" });
  }
});
var loginSchema = z.object({
  mode: z.enum(["employee_pin", "email_password"]),
  companyId: z.number().int().positive().optional(),
  employeeCode: z.string().min(1).max(40).optional(),
  email: z.string().email().optional(),
  secret: z.string().min(3).max(120)
});
authAndSetupRouter.post("/auth/login", loginIpLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid credentials format" });
      return;
    }
    const { mode, companyId, employeeCode, email, secret } = parsed.data;
    if (mode === "employee_pin") {
      if (!employeeCode) {
        res.status(400).json({ error: "Employee ID is required" });
        return;
      }
      const normalizedCode = employeeCode.trim().toUpperCase();
      const throttle2 = isAuthTargetThrottled(req, "login_emp", normalizedCode);
      if (throttle2.throttled) {
        res.setHeader("Retry-After", String(throttle2.retryAfterSec));
        res.status(429).json({ error: "Too many failed login attempts. Please try again later." });
        return;
      }
      const empQuery = companyId ? and3(eq6(employees3.companyId, companyId), eq6(employees3.employeeCode, normalizedCode)) : eq6(employees3.employeeCode, normalizedCode);
      const empMatches = await db.select().from(employees3).where(empQuery).limit(2);
      if (empMatches.length > 1) {
        await recordAudit({
          companyId: null,
          actorUserId: null,
          actorName: normalizedCode,
          action: "LOGIN_FAILED_AMBIGUOUS_CODE",
          entityType: "auth",
          entityId: normalizedCode,
          ipAddress: req.ip
        });
        res.status(400).json({ error: "Company context is required for this Employee ID" });
        return;
      }
      const emp = empMatches[0];
      if (!emp) {
        recordAuthTargetFailure(req, "login_emp", normalizedCode);
        await recordAudit({
          companyId: companyId ?? null,
          actorUserId: null,
          actorName: normalizedCode,
          action: "LOGIN_FAILED",
          entityType: "auth",
          entityId: normalizedCode,
          newValues: { mode: "employee_pin" },
          ipAddress: req.ip
        });
        res.status(401).json({ error: "Invalid Employee ID or PIN" });
        return;
      }
      const userRows = await db.select().from(users3).where(and3(eq6(users3.employeeId, emp.id), eq6(users3.companyId, emp.companyId))).limit(1);
      let userRow2 = userRows[0];
      if (userRow2?.lockedUntil && userRow2.lockedUntil > /* @__PURE__ */ new Date()) {
        recordAuthTargetFailure(req, "login_emp", normalizedCode);
        res.status(429).json({ error: "Too many failed login attempts. Please try again later." });
        return;
      }
      const pinOk = verifySecret(secret, emp.pinHash);
      if (!pinOk) {
        recordAuthTargetFailure(req, "login_emp", normalizedCode);
        if (userRow2) {
          const attempts = userRow2.failedLoginAttempts + 1;
          const lockedUntil = attempts >= 8 ? new Date(Date.now() + 15 * 60 * 1e3) : null;
          await db.update(users3).set({ failedLoginAttempts: attempts, lockedUntil }).where(eq6(users3.id, userRow2.id));
        }
        await recordAudit({
          companyId: emp.companyId,
          actorUserId: userRow2?.id ?? null,
          actorName: emp.employeeCode,
          action: "LOGIN_FAILED",
          entityType: "auth",
          entityId: emp.id,
          newValues: { mode: "employee_pin" },
          ipAddress: req.ip
        });
        res.status(401).json({ error: "Invalid Employee ID or PIN" });
        return;
      }
      if (emp.status !== "ACTIVE" && emp.status !== "ON_LEAVE") {
        res.status(403).json({ error: "Employee account is inactive or suspended" });
        return;
      }
      if (!userRow2) {
        const [created] = await db.insert(users3).values({
          uid: `emp:${emp.companyId}:${emp.employeeCode}`,
          companyId: emp.companyId,
          email: emp.email || `${emp.employeeCode.toLowerCase()}@employee.local`,
          displayName: emp.fullName,
          role: "EMPLOYEE",
          passwordHash: emp.pinHash,
          employeeId: emp.id,
          avatarUrl: emp.avatarUrl,
          isActive: true
        }).returning();
        userRow2 = created;
      } else {
        await db.update(users3).set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: /* @__PURE__ */ new Date() }).where(eq6(users3.id, userRow2.id));
      }
      if (!userRow2 || !userRow2.isActive || !userRow2.companyId || !userRow2.employeeId) {
        res.status(403).json({ error: "User account is disabled or incomplete" });
        return;
      }
      clearAuthTargetFailures(req, "login_emp", normalizedCode);
      const token2 = signSessionToken({
        userId: userRow2.id,
        uid: userRow2.uid,
        companyId: userRow2.companyId,
        role: userRow2.role,
        employeeId: emp.id
      });
      setSessionCookie(req, res, token2);
      await recordAudit({
        companyId: userRow2.companyId,
        actorUserId: userRow2.id,
        actorName: userRow2.displayName,
        action: "LOGIN_SUCCESS",
        entityType: "auth",
        entityId: userRow2.id,
        newValues: { mode: "employee_pin", role: userRow2.role },
        ipAddress: req.ip
      });
      res.json({
        token: token2,
        user: {
          id: userRow2.id,
          email: userRow2.email,
          displayName: userRow2.displayName,
          role: userRow2.role,
          companyId: userRow2.companyId,
          employeeId: emp.id,
          avatarUrl: emp.avatarUrl
        }
      });
      return;
    }
    if (!email) {
      res.status(400).json({ error: "Email is required" });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const throttle = isAuthTargetThrottled(req, "login_email", normalizedEmail);
    if (throttle.throttled) {
      res.setHeader("Retry-After", String(throttle.retryAfterSec));
      res.status(429).json({ error: "Too many failed login attempts. Please try again later." });
      return;
    }
    const userMatches = await db.select().from(users3).where(eq6(users3.email, normalizedEmail)).limit(2);
    if (userMatches.length > 1) {
      recordAuthTargetFailure(req, "login_email", normalizedEmail);
      await recordAudit({
        companyId: null,
        actorUserId: null,
        actorName: normalizedEmail,
        action: "LOGIN_FAILED_AMBIGUOUS_EMAIL",
        entityType: "auth",
        entityId: normalizedEmail,
        ipAddress: req.ip
      });
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    const userRow = userMatches[0];
    if (!userRow || !userRow.passwordHash) {
      recordAuthTargetFailure(req, "login_email", normalizedEmail);
      await recordAudit({
        companyId: userRow?.companyId ?? null,
        actorUserId: userRow?.id ?? null,
        actorName: normalizedEmail,
        action: "LOGIN_FAILED",
        entityType: "auth",
        entityId: normalizedEmail,
        newValues: { mode: "email_password" },
        ipAddress: req.ip
      });
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    if (userRow.lockedUntil && userRow.lockedUntil > /* @__PURE__ */ new Date()) {
      recordAuthTargetFailure(req, "login_email", normalizedEmail);
      res.status(429).json({ error: "Account temporarily locked. Please try again later." });
      return;
    }
    if (!verifySecret(secret, userRow.passwordHash)) {
      recordAuthTargetFailure(req, "login_email", normalizedEmail);
      const attempts = userRow.failedLoginAttempts + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1e3) : null;
      await db.update(users3).set({ failedLoginAttempts: attempts, lockedUntil }).where(eq6(users3.id, userRow.id));
      await recordAudit({
        companyId: userRow.companyId,
        actorUserId: userRow.id,
        actorName: userRow.email,
        action: "LOGIN_FAILED",
        entityType: "auth",
        entityId: userRow.id,
        newValues: { mode: "email_password" },
        ipAddress: req.ip
      });
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }
    if (!userRow.isActive || !userRow.companyId) {
      res.status(403).json({ error: "Account is disabled or missing company assignment" });
      return;
    }
    if (userRow.role === "EMPLOYEE") {
      if (!userRow.employeeId) {
        res.status(403).json({ error: "Employee account is missing employee profile association" });
        return;
      }
      const [emp] = await db.select({ id: employees3.id, status: employees3.status }).from(employees3).where(and3(eq6(employees3.id, userRow.employeeId), eq6(employees3.companyId, userRow.companyId))).limit(1);
      if (!emp || emp.status === "TERMINATED" || emp.status === "SUSPENDED") {
        res.status(403).json({ error: "Employee profile is inactive or suspended" });
        return;
      }
    }
    await db.update(users3).set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: /* @__PURE__ */ new Date() }).where(eq6(users3.id, userRow.id));
    clearAuthTargetFailures(req, "login_email", normalizedEmail);
    const token = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      companyId: userRow.companyId,
      role: userRow.role,
      employeeId: userRow.employeeId
    });
    setSessionCookie(req, res, token);
    await recordAudit({
      companyId: userRow.companyId,
      actorUserId: userRow.id,
      actorName: userRow.displayName,
      action: "LOGIN_SUCCESS",
      entityType: "auth",
      entityId: userRow.id,
      newValues: { mode: "email_password", role: userRow.role },
      ipAddress: req.ip
    });
    res.json({
      token,
      user: {
        id: userRow.id,
        email: userRow.email,
        displayName: userRow.displayName,
        role: userRow.role,
        companyId: userRow.companyId,
        employeeId: userRow.employeeId,
        avatarUrl: userRow.avatarUrl
      }
    });
  } catch (err) {
    console.error("Login error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Authentication failed" });
  }
});
authAndSetupRouter.post("/auth/logout", async (req, res) => {
  try {
    const authResult = await authenticateRequest(req);
    if (authResult.ok && authResult.auth.tokenJti && authResult.auth.tokenExp) {
      await revokeSessionToken(authResult.auth.tokenJti, authResult.auth.tokenExp);
      await recordAudit({
        companyId: authResult.auth.companyId,
        actorUserId: authResult.auth.userId,
        actorName: authResult.auth.displayName,
        action: "SESSION_LOGOUT",
        entityType: "auth",
        entityId: authResult.auth.userId,
        ipAddress: req.ip
      });
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  } catch {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  }
});
authAndSetupRouter.get("/auth/me", requireAuth, async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!authCtx.companyId) {
      res.status(403).json({ error: "Forbidden: Account has no valid company association" });
      return;
    }
    const [company] = await db.select().from(companies3).where(eq6(companies3.id, authCtx.companyId)).limit(1);
    if (!company) {
      res.status(403).json({ error: "Forbidden: Assigned company does not exist" });
      return;
    }
    const [settings] = await db.select().from(companySettings3).where(eq6(companySettings3.companyId, authCtx.companyId)).limit(1);
    let employee = null;
    if (authCtx.employeeId) {
      const [emp] = await db.select({
        id: employees3.id,
        employeeCode: employees3.employeeCode,
        fullName: employees3.fullName,
        fullNameAr: employees3.fullNameAr,
        departmentId: employees3.departmentId,
        positionId: employees3.positionId,
        status: employees3.status,
        avatarUrl: employees3.avatarUrl,
        hireDate: employees3.hireDate
      }).from(employees3).where(and3(eq6(employees3.id, authCtx.employeeId), eq6(employees3.companyId, authCtx.companyId))).limit(1);
      employee = emp ?? null;
    }
    res.json({
      user: {
        userId: authCtx.userId,
        uid: authCtx.uid,
        email: authCtx.email,
        displayName: authCtx.displayName,
        role: authCtx.role,
        companyId: authCtx.companyId,
        employeeId: authCtx.employeeId,
        supervisorDepartmentId: authCtx.supervisorDepartmentId
      },
      company,
      settings: settings ?? null,
      employee
    });
  } catch (err) {
    console.error("Auth me error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Unable to load user profile" });
  }
});
var changePasswordSchema = z.object({
  currentSecret: z.string().min(3).max(120),
  newSecret: z.string().min(4).max(120)
});
authAndSetupRouter.post("/auth/change-password", requireAuth, async (req, res) => {
  try {
    const authCtx = req.auth;
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Current credential and a new PIN/password (min 4 chars) are required" });
      return;
    }
    const { currentSecret, newSecret } = parsed.data;
    if (currentSecret === newSecret) {
      res.status(400).json({ error: "New PIN/password must differ from your current one" });
      return;
    }
    const [userRow] = await db.select().from(users3).where(eq6(users3.id, authCtx.userId)).limit(1);
    if (!userRow) {
      res.status(404).json({ error: "Account not found" });
      return;
    }
    if (userRow.role !== "EMPLOYEE" && newSecret.length < 6) {
      res.status(400).json({ error: "Administrator password must be at least 6 characters" });
      return;
    }
    let verified = userRow.passwordHash ? verifySecret(currentSecret, userRow.passwordHash) : false;
    if (!verified && userRow.employeeId && userRow.companyId) {
      const [emp] = await db.select({ pinHash: employees3.pinHash }).from(employees3).where(and3(eq6(employees3.id, userRow.employeeId), eq6(employees3.companyId, userRow.companyId))).limit(1);
      if (emp?.pinHash) {
        verified = verifySecret(currentSecret, emp.pinHash);
      }
    }
    if (!verified) {
      await recordAudit({
        companyId: authCtx.companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "PASSWORD_CHANGE_FAILED",
        entityType: "user",
        entityId: authCtx.userId,
        ipAddress: req.ip
      });
      res.status(401).json({ error: "Current PIN or password is incorrect" });
      return;
    }
    const newHash = hashSecret(newSecret);
    await db.update(users3).set({ passwordHash: newHash }).where(eq6(users3.id, userRow.id));
    if (userRow.role === "EMPLOYEE" && userRow.employeeId && userRow.companyId) {
      await db.update(employees3).set({ pinHash: newHash, updatedAt: /* @__PURE__ */ new Date() }).where(and3(eq6(employees3.id, userRow.employeeId), eq6(employees3.companyId, userRow.companyId)));
    }
    await revokeUserSessions(userRow.id);
    const freshToken = signSessionToken({
      userId: userRow.id,
      uid: userRow.uid,
      companyId: userRow.companyId,
      role: userRow.role,
      employeeId: userRow.employeeId
    });
    setSessionCookie(req, res, freshToken);
    await recordAudit({
      companyId: authCtx.companyId,
      actorUserId: authCtx.userId,
      actorName: authCtx.displayName,
      action: "PASSWORD_OR_PIN_CHANGED",
      entityType: "user",
      entityId: authCtx.userId,
      newValues: { role: userRow.role, syncedEmployeePin: userRow.role === "EMPLOYEE" && Boolean(userRow.employeeId) },
      ipAddress: req.ip
    });
    res.json({ ok: true, token: freshToken });
  } catch (err) {
    console.error("Change password error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to update password or PIN" });
  }
});
async function getActiveShiftForEmployee(companyId, employeeId) {
  const assigns = await db.select().from(shiftAssignments3).where(and3(eq6(shiftAssignments3.companyId, companyId), eq6(shiftAssignments3.employeeId, employeeId)));
  const sorted = assigns.sort((a, b) => a.effectiveFrom < b.effectiveFrom ? 1 : -1);
  const targetShiftId = sorted[0]?.shiftId;
  const shiftRows = targetShiftId ? await db.select().from(shifts3).where(and3(eq6(shifts3.id, targetShiftId), eq6(shifts3.companyId, companyId))).limit(1) : await db.select().from(shifts3).where(eq6(shifts3.companyId, companyId)).limit(1);
  const s = shiftRows[0];
  if (!s) return null;
  return {
    id: s.id,
    name: s.name,
    nameAr: s.nameAr,
    shiftType: s.shiftType,
    startTime: s.startTime,
    endTime: s.endTime,
    isOvernight: s.isOvernight,
    breakMinutes: s.breakMinutes,
    graceMinutes: s.graceMinutes,
    expectedHours: Number(s.expectedHours),
    overtimeEnabled: s.overtimeEnabled,
    overtimeStartAfterMinutes: s.overtimeStartAfterMinutes,
    applicableDays: s.applicableDays
  };
}
var kioskLookupSchema = z.object({
  companyId: z.number().int().positive().optional(),
  employeeCode: z.string().min(1).max(40),
  pin: z.string().min(3).max(20)
});
authAndSetupRouter.post("/kiosk/lookup", kioskIpLimiter, async (req, res) => {
  try {
    const parsed = kioskLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid Employee ID or PIN format" });
      return;
    }
    const code = parsed.data.employeeCode.trim().toUpperCase();
    const throttle = isAuthTargetThrottled(req, "kiosk", code);
    if (throttle.throttled) {
      res.setHeader("Retry-After", String(throttle.retryAfterSec));
      res.status(429).json({ error: "Too many failed kiosk attempts. Please try again later." });
      return;
    }
    const empMatches = await db.select().from(employees3).where(
      parsed.data.companyId ? and3(eq6(employees3.companyId, parsed.data.companyId), eq6(employees3.employeeCode, code)) : eq6(employees3.employeeCode, code)
    ).limit(2);
    if (empMatches.length > 1) {
      res.status(400).json({ error: "Company context is required for this Employee ID" });
      return;
    }
    const emp = empMatches[0];
    if (!emp || !verifySecret(parsed.data.pin, emp.pinHash)) {
      recordAuthTargetFailure(req, "kiosk", code);
      await recordAudit({
        companyId: emp?.companyId ?? parsed.data.companyId ?? null,
        actorUserId: null,
        actorName: code,
        action: "KIOSK_LOOKUP_FAILED",
        entityType: "kiosk",
        entityId: code,
        ipAddress: req.ip
      });
      res.status(401).json({ error: "Invalid Employee ID or PIN" });
      return;
    }
    if (emp.status !== "ACTIVE" && emp.status !== "ON_LEAVE") {
      res.status(403).json({ error: `Employee status is ${emp.status}. Contact HR.` });
      return;
    }
    const [settings] = await db.select({ kioskEnabled: companySettings3.kioskEnabled }).from(companySettings3).where(eq6(companySettings3.companyId, emp.companyId)).limit(1);
    if (settings && settings.kioskEnabled === false) {
      res.status(403).json({ error: "Kiosk terminal is disabled by company policy" });
      return;
    }
    clearAuthTargetFailures(req, "kiosk", code);
    const [company] = await db.select().from(companies3).where(eq6(companies3.id, emp.companyId)).limit(1);
    const timeZone = company?.timezone ?? "Africa/Cairo";
    const shift = await getActiveShiftForEmployee(emp.companyId, emp.id);
    const now = /* @__PURE__ */ new Date();
    const workDate = shift ? resolveWorkDateForTimestamp(now, shift, timeZone) : getZonedDateParts(now, timeZone).dateStr;
    const [todayRec] = await db.select().from(attendanceRecords3).where(
      and3(
        eq6(attendanceRecords3.companyId, emp.companyId),
        eq6(attendanceRecords3.employeeId, emp.id),
        eq6(attendanceRecords3.workDate, workDate)
      )
    ).limit(1);
    res.json({
      employee: {
        id: emp.id,
        companyId: emp.companyId,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        fullNameAr: emp.fullNameAr,
        avatarUrl: emp.avatarUrl
      },
      companyName: company?.name ?? "Vivamus",
      companyNameAr: company?.nameAr ?? company?.name ?? "\u0641\u064A\u0641\u0627\u0645\u0648\u0633",
      timezone: timeZone,
      workDate,
      shift,
      todayRecord: todayRec ?? null
    });
  } catch (err) {
    console.error("Kiosk lookup error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to look up employee" });
  }
});
async function executeAttendancePunch(params) {
  const { companyId, employeeId, action, timestamp: timestamp2, syncSource, clientTxId, actorUserId, deviceInfo, flaggedNote } = params;
  return await runInDbTransaction(async () => {
    if (clientTxId) {
      const existingEvent = await db.select().from(attendanceEvents3).where(and3(eq6(attendanceEvents3.clientTxId, clientTxId), eq6(attendanceEvents3.companyId, companyId))).limit(1);
      if (existingEvent[0]) {
        const [existingRec2] = existingEvent[0].attendanceRecordId ? await db.select().from(attendanceRecords3).where(
          and3(
            eq6(attendanceRecords3.id, existingEvent[0].attendanceRecordId),
            eq6(attendanceRecords3.companyId, companyId)
          )
        ).limit(1) : [];
        return { deduplicated: true, record: existingRec2 ?? null };
      }
    }
    const [emp] = await db.select().from(employees3).where(and3(eq6(employees3.id, employeeId), eq6(employees3.companyId, companyId))).limit(1);
    if (!emp || emp.status !== "ACTIVE" && emp.status !== "ON_LEAVE") {
      throw new Error("EMPLOYEE_INACTIVE");
    }
    const [company] = await db.select().from(companies3).where(eq6(companies3.id, companyId)).limit(1);
    const timeZone = company?.timezone ?? "Africa/Cairo";
    const shift = await getActiveShiftForEmployee(companyId, employeeId);
    const fallbackShift = shift ?? {
      id: 0,
      name: "Standard Shift",
      startTime: "09:00",
      endTime: "17:00",
      isOvernight: false,
      breakMinutes: 60,
      graceMinutes: 15,
      expectedHours: 7,
      overtimeEnabled: true,
      overtimeStartAfterMinutes: 30,
      applicableDays: [0, 1, 2, 3, 4]
    };
    const workDate = resolveWorkDateForTimestamp(timestamp2, fallbackShift, timeZone);
    const [yStr, mStr] = workDate.split("-");
    const closings = await db.select().from(monthlyClosings3).where(
      and3(
        eq6(monthlyClosings3.companyId, companyId),
        eq6(monthlyClosings3.year, Number(yStr)),
        eq6(monthlyClosings3.month, Number(mStr))
      )
    );
    const latestClosing = closings.sort((a, b) => b.version - a.version)[0];
    if (latestClosing?.status === "CLOSED") {
      throw new Error("MONTH_CLOSED");
    }
    const [existingRec] = await db.select().from(attendanceRecords3).where(
      and3(
        eq6(attendanceRecords3.companyId, companyId),
        eq6(attendanceRecords3.employeeId, employeeId),
        eq6(attendanceRecords3.workDate, workDate)
      )
    ).limit(1);
    const perms = await db.select().from(permissionRequests3).where(
      and3(
        eq6(permissionRequests3.companyId, companyId),
        eq6(permissionRequests3.employeeId, employeeId),
        eq6(permissionRequests3.permissionDate, workDate),
        eq6(permissionRequests3.status, "APPROVED")
      )
    );
    if (action === "CHECK_IN") {
      if (existingRec?.checkInAt) {
        throw new Error("DUPLICATE_CHECK_IN");
      }
      const metrics2 = calculateAttendanceMetrics({
        workDate,
        checkInAt: timestamp2,
        checkOutAt: null,
        shift: fallbackShift,
        timeZone,
        approvedPermissions: perms
      });
      let saved;
      try {
        const inserted = await db.insert(attendanceRecords3).values({
          companyId,
          employeeId,
          workDate,
          shiftId: shift?.id ?? null,
          checkInAt: timestamp2,
          status: metrics2.status,
          lateMinutes: metrics2.lateMinutes,
          syncSource,
          clientTxId: clientTxId ?? null,
          notes: flaggedNote ?? null
        }).returning();
        saved = inserted[0];
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          throw new Error("DUPLICATE_CHECK_IN");
        }
        throw err;
      }
      await db.insert(attendanceEvents3).values({
        companyId,
        attendanceRecordId: saved.id,
        employeeId,
        eventType: "CHECK_IN",
        eventTime: timestamp2,
        updatedValue: {
          checkInAt: timestamp2.toISOString(),
          status: metrics2.status,
          lateMinutes: metrics2.lateMinutes,
          ...flaggedNote ? { flagged: flaggedNote } : {}
        },
        reason: flaggedNote ?? null,
        actorUserId: actorUserId ?? null,
        deviceInfo: deviceInfo ?? syncSource,
        clientTxId: clientTxId ?? null
      });
      if (metrics2.lateMinutes > 0) {
        await createNotification({
          companyId,
          targetRole: "HR_MANAGER",
          title: `Late arrival: ${emp.fullName}`,
          titleAr: `\u062A\u0623\u062E\u064A\u0631 \u062D\u0636\u0648\u0631: ${emp.fullNameAr || emp.fullName}`,
          message: `${emp.employeeCode} checked in ${metrics2.lateMinutes} minutes after grace period.`,
          messageAr: `\u0633\u062C\u0644 \u0627\u0644\u062D\u0636\u0648\u0631 \u0645\u062A\u0623\u062E\u0631\u0627\u064B \u0628\u0640 ${metrics2.lateMinutes} \u062F\u0642\u064A\u0642\u0629 \u0628\u0639\u062F \u0641\u062A\u0631\u0629 \u0627\u0644\u0633\u0645\u0627\u062D.`,
          category: "ATTENDANCE",
          referenceType: "attendance",
          referenceId: saved.id
        });
      }
      return { deduplicated: false, record: saved };
    }
    if (!existingRec || !existingRec.checkInAt) {
      throw new Error("NO_CHECK_IN");
    }
    if (existingRec.checkOutAt) {
      throw new Error("DUPLICATE_CHECK_OUT");
    }
    if (timestamp2.getTime() < existingRec.checkInAt.getTime()) {
      throw new Error("INVALID_CHECKOUT_TIME");
    }
    const metrics = calculateAttendanceMetrics({
      workDate,
      checkInAt: existingRec.checkInAt,
      checkOutAt: timestamp2,
      shift: fallbackShift,
      timeZone,
      approvedPermissions: perms
    });
    const combinedNote = flaggedNote ? existingRec.notes ? `${existingRec.notes} | ${flaggedNote}` : flaggedNote : existingRec.notes;
    const [updated] = await db.update(attendanceRecords3).set({
      checkOutAt: timestamp2,
      status: metrics.status,
      workedMinutes: metrics.workedMinutes,
      regularMinutes: metrics.regularMinutes,
      lateMinutes: metrics.lateMinutes,
      earlyLeaveMinutes: metrics.earlyLeaveMinutes,
      overtimeMinutes: metrics.overtimeMinutes,
      breakMinutes: metrics.breakMinutes,
      notes: combinedNote,
      updatedAt: /* @__PURE__ */ new Date()
    }).where(eq6(attendanceRecords3.id, existingRec.id)).returning();
    await db.insert(attendanceEvents3).values({
      companyId,
      attendanceRecordId: existingRec.id,
      employeeId,
      eventType: "CHECK_OUT",
      eventTime: timestamp2,
      updatedValue: {
        checkOutAt: timestamp2.toISOString(),
        workedMinutes: metrics.workedMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        status: metrics.status,
        ...flaggedNote ? { flagged: flaggedNote } : {}
      },
      reason: flaggedNote ?? null,
      actorUserId: actorUserId ?? null,
      deviceInfo: deviceInfo ?? syncSource,
      clientTxId: clientTxId ?? null
    });
    return { deduplicated: false, record: updated };
  });
}
var kioskPunchSchema = z.object({
  companyId: z.number().int().positive().optional(),
  employeeCode: z.string().min(1).max(40),
  pin: z.string().min(3).max(20),
  action: z.enum(["CHECK_IN", "CHECK_OUT"]),
  clientTxId: z.string().max(120).optional(),
  timestampIso: z.string().datetime().optional(),
  isOfflineSync: z.boolean().optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  accuracyMeters: z.number().min(0).max(5e4).optional()
});
authAndSetupRouter.post("/kiosk/punch", kioskIpLimiter, async (req, res) => {
  try {
    const parsed = kioskPunchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid punch request" });
      return;
    }
    const code = parsed.data.employeeCode.trim().toUpperCase();
    const throttle = isAuthTargetThrottled(req, "kiosk", code);
    if (throttle.throttled) {
      res.setHeader("Retry-After", String(throttle.retryAfterSec));
      res.status(429).json({ error: "Too many failed kiosk attempts. Please try again later." });
      return;
    }
    const empMatches = await db.select().from(employees3).where(
      parsed.data.companyId ? and3(eq6(employees3.companyId, parsed.data.companyId), eq6(employees3.employeeCode, code)) : eq6(employees3.employeeCode, code)
    ).limit(2);
    if (empMatches.length > 1) {
      res.status(400).json({ error: "Company context is required for this Employee ID" });
      return;
    }
    const emp = empMatches[0];
    if (!emp || !verifySecret(parsed.data.pin, emp.pinHash)) {
      recordAuthTargetFailure(req, "kiosk", code);
      await recordAudit({
        companyId: emp?.companyId ?? parsed.data.companyId ?? null,
        actorUserId: null,
        actorName: code,
        action: "KIOSK_PUNCH_AUTH_FAILED",
        entityType: "kiosk",
        entityId: code,
        ipAddress: req.ip
      });
      res.status(401).json({ error: "Invalid Employee ID or PIN" });
      return;
    }
    const [settings] = await db.select({ kioskEnabled: companySettings3.kioskEnabled }).from(companySettings3).where(eq6(companySettings3.companyId, emp.companyId)).limit(1);
    if (settings && settings.kioskEnabled === false) {
      res.status(403).json({ error: "Kiosk terminal is disabled by company policy" });
      return;
    }
    clearAuthTargetFailures(req, "kiosk", code);
    const serverNow = /* @__PURE__ */ new Date();
    let punchTime = serverNow;
    let syncSource = "KIOSK";
    let flaggedNote;
    if (parsed.data.isOfflineSync && parsed.data.timestampIso) {
      const candidate = new Date(parsed.data.timestampIso);
      const maxFutureMs = 2 * 60 * 1e3;
      const maxPastMs = 365 * 24 * 60 * 60 * 1e3;
      if (Number.isNaN(candidate.getTime()) || candidate.getTime() - serverNow.getTime() > maxFutureMs || serverNow.getTime() - candidate.getTime() > maxPastMs) {
        res.status(400).json({ error: "Offline punch timestamp is outside allowable bounds" });
        return;
      }
      punchTime = candidate;
      syncSource = "OFFLINE_SYNC";
      if (Math.abs(serverNow.getTime() - candidate.getTime()) > 15 * 60 * 1e3) {
        flaggedNote = "[OFFLINE_SYNC_FLAGGED] Timestamp differs from server time; review recommended.";
        await recordAudit({
          companyId: emp.companyId,
          actorUserId: null,
          actorName: emp.employeeCode,
          action: "OFFLINE_PUNCH_FLAGGED",
          entityType: "attendance_record",
          entityId: emp.id,
          newValues: {
            employeeCode: emp.employeeCode,
            action: parsed.data.action,
            claimedTimestamp: candidate.toISOString(),
            serverTimestamp: serverNow.toISOString()
          },
          ipAddress: req.ip
        });
      }
    }
    const geofencePolicy = await getGeofencePolicy(emp.companyId);
    const geo = evaluateGeofence(
      geofencePolicy,
      {
        latitude: parsed.data.latitude ?? null,
        longitude: parsed.data.longitude ?? null,
        accuracyMeters: parsed.data.accuracyMeters ?? null
      },
      { isKiosk: true }
    );
    if (!geo.allowed) {
      res.status(403).json({ error: geo.errorMessage || "Outside office geofence" });
      return;
    }
    const combinedNote = [flaggedNote, geo.flagNote].filter(Boolean).join(" | ") || void 0;
    const result = await executeAttendancePunch({
      companyId: emp.companyId,
      employeeId: emp.id,
      action: parsed.data.action,
      timestamp: punchTime,
      syncSource,
      clientTxId: parsed.data.clientTxId,
      deviceInfo: syncSource === "OFFLINE_SYNC" ? "Kiosk Offline Sync" : "Kiosk Terminal",
      flaggedNote: combinedNote
    });
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "DUPLICATE_CHECK_IN") {
      res.status(409).json({ error: "Already checked in for this shift today" });
      return;
    }
    if (msg === "DUPLICATE_CHECK_OUT") {
      res.status(409).json({ error: "Already checked out for this shift today" });
      return;
    }
    if (msg === "NO_CHECK_IN") {
      res.status(400).json({ error: "Cannot check out before checking in" });
      return;
    }
    if (msg === "INVALID_CHECKOUT_TIME") {
      res.status(400).json({ error: "Check-out time cannot be earlier than check-in time" });
      return;
    }
    if (msg === "EMPLOYEE_INACTIVE") {
      res.status(403).json({ error: "Employee account is inactive or suspended" });
      return;
    }
    if (msg === "MONTH_CLOSED") {
      res.status(403).json({ error: "This attendance month is closed by HR" });
      return;
    }
    console.error("Kiosk punch error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to record attendance" });
  }
});

// src/server/routes/hrWorkflows.ts
import { Router as Router2 } from "express";
import { and as and5, desc, eq as eq9, inArray } from "drizzle-orm";
import { z as z2 } from "zod";

// src/server/reportService.ts
import { and as and4, eq as eq7, gte, lte } from "drizzle-orm";
async function generateMonthlyReport(params) {
  const { companyId, year, month, departmentId, employeeId, shiftId } = params;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
  const [company] = await db.select().from(companies3).where(eq7(companies3.id, companyId)).limit(1);
  const [settings] = await db.select().from(companySettings3).where(eq7(companySettings3.companyId, companyId)).limit(1);
  const deptRows = await db.select().from(departments3).where(eq7(departments3.companyId, companyId));
  const shiftRows = await db.select().from(shifts3).where(eq7(shifts3.companyId, companyId));
  const ltRows = await db.select().from(leaveTypes3).where(eq7(leaveTypes3.companyId, companyId));
  let empRows = await db.select().from(employees3).where(eq7(employees3.companyId, companyId));
  if (departmentId) empRows = empRows.filter((e) => e.departmentId === departmentId);
  if (employeeId) empRows = empRows.filter((e) => e.id === employeeId);
  const assignmentRows = await db.select().from(shiftAssignments3).where(eq7(shiftAssignments3.companyId, companyId));
  const attRows = await db.select().from(attendanceRecords3).where(
    and4(
      eq7(attendanceRecords3.companyId, companyId),
      gte(attendanceRecords3.workDate, startDate),
      lte(attendanceRecords3.workDate, endDate)
    )
  );
  const leaveRows = await db.select().from(leaveRequests3).where(
    and4(
      eq7(leaveRequests3.companyId, companyId),
      eq7(leaveRequests3.status, "APPROVED"),
      lte(leaveRequests3.startDate, endDate),
      gte(leaveRequests3.endDate, startDate)
    )
  );
  const permRows = await db.select().from(permissionRequests3).where(
    and4(
      eq7(permissionRequests3.companyId, companyId),
      eq7(permissionRequests3.status, "APPROVED"),
      gte(permissionRequests3.permissionDate, startDate),
      lte(permissionRequests3.permissionDate, endDate)
    )
  );
  const holidayRows = await db.select().from(holidays3).where(
    and4(
      eq7(holidays3.companyId, companyId),
      gte(holidays3.holidayDate, startDate),
      lte(holidays3.holidayDate, endDate)
    )
  );
  const closingRows = await db.select().from(monthlyClosings3).where(
    and4(
      eq7(monthlyClosings3.companyId, companyId),
      eq7(monthlyClosings3.year, year),
      eq7(monthlyClosings3.month, month)
    )
  );
  const latestClosing = closingRows.sort((a, b) => b.version - a.version)[0] ?? null;
  const deptMap = new Map(deptRows.map((d) => [d.id, d]));
  const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));
  const ltMap = new Map(ltRows.map((lt) => [lt.id, lt]));
  const defaultWorkingDays = settings?.workingDays ?? [0, 1, 2, 3, 4];
  const todayStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const employeeReports = [];
  for (const emp of empRows) {
    const empAssigns = assignmentRows.filter((a) => a.employeeId === emp.id).sort((a, b) => a.effectiveFrom < b.effectiveFrom ? 1 : -1);
    const currentAssign = empAssigns[0];
    const assignedShift = currentAssign ? shiftMap.get(currentAssign.shiftId) ?? null : null;
    if (shiftId && assignedShift?.id !== shiftId) {
      continue;
    }
    const dept = emp.departmentId ? deptMap.get(emp.departmentId) : null;
    const empWorkingDays = emp.weeklyWorkingDays ?? dept?.customWorkingDays ?? assignedShift?.applicableDays ?? defaultWorkingDays;
    const cells = [];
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
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (dateStr < emp.hireDate || emp.archivedAt && dateStr > emp.archivedAt.toISOString().slice(0, 10)) {
        cells.push({
          date: dateStr,
          status: "NOT_HIRED",
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: null
        });
        continue;
      }
      const dow = (/* @__PURE__ */ new Date(`${dateStr}T12:00:00Z`)).getUTCDay();
      const rec = attRows.find((r) => r.employeeId === emp.id && r.workDate === dateStr);
      const leave = leaveRows.find((l) => l.employeeId === emp.id && dateStr >= l.startDate && dateStr <= l.endDate);
      const dayPerms = permRows.filter((p) => p.employeeId === emp.id && p.permissionDate === dateStr);
      const holiday = holidayRows.find(
        (h) => h.holidayDate === dateStr && (!h.departmentId || h.departmentId === emp.departmentId)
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
        if (rec.status === "INCOMPLETE") {
          cells.push({
            date: dateStr,
            status: "INCOMPLETE",
            recordId: rec.id,
            checkInAt: rec.checkInAt ? rec.checkInAt.toISOString() : null,
            checkOutAt: null,
            workedMinutes: rec.workedMinutes,
            lateMinutes: rec.lateMinutes,
            earlyLeaveMinutes: rec.earlyLeaveMinutes,
            overtimeMinutes: rec.overtimeMinutes,
            note: rec.notes
          });
        } else {
          presentDays++;
          const cellStatus = rec.status === "LATE" ? "LATE" : rec.status === "EARLY_LEAVE" ? "EARLY_LEAVE" : rec.status === "OVERTIME" ? "OVERTIME" : "PRESENT";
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
            note: rec.notes
          });
        }
        continue;
      }
      if (holiday && holiday.holidayType !== "SPECIAL_WORKDAY") {
        cells.push({
          date: dateStr,
          status: "HOLIDAY",
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: holiday.name
        });
        continue;
      }
      if (leave) {
        scheduledDays++;
        const lt = ltMap.get(leave.leaveTypeId);
        if (lt?.code === "SICK") sickLeaveDays++;
        else if (lt?.code === "UNPAID") unpaidLeaveDays++;
        else annualLeaveDays++;
        cells.push({
          date: dateStr,
          status: "LEAVE",
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: lt?.name ?? "Approved Leave"
        });
        continue;
      }
      const isWorkingDay = empWorkingDays.includes(dow) || holiday?.holidayType === "SPECIAL_WORKDAY";
      if (!isWorkingDay) {
        cells.push({
          date: dateStr,
          status: "DAY_OFF",
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: null
        });
        continue;
      }
      if (dayPerms.length > 0 && dateStr <= todayStr) {
        scheduledDays++;
        cells.push({
          date: dateStr,
          status: "PERMISSION",
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: dayPerms[0].reason
        });
        continue;
      }
      if (dateStr < todayStr) {
        scheduledDays++;
        absentDays++;
        cells.push({
          date: dateStr,
          status: "ABSENT",
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: null
        });
      } else {
        scheduledDays++;
        cells.push({
          date: dateStr,
          status: "DAY_OFF",
          recordId: null,
          checkInAt: null,
          checkOutAt: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          overtimeMinutes: 0,
          note: "Scheduled"
        });
      }
    }
    const effectiveWorkingTarget = Math.max(1, scheduledDays - annualLeaveDays - sickLeaveDays - unpaidLeaveDays);
    const attendanceRate = Math.min(100, Math.round(presentDays / effectiveWorkingTarget * 1e3) / 10);
    employeeReports.push({
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      fullNameAr: emp.fullNameAr,
      departmentName: dept?.name ?? "Unassigned",
      departmentNameAr: dept?.nameAr ?? dept?.name ?? "\u063A\u064A\u0631 \u0645\u062D\u062F\u062F",
      departmentId: emp.departmentId,
      shiftName: assignedShift?.name ?? "Unassigned",
      shiftNameAr: assignedShift?.nameAr ?? assignedShift?.name ?? "\u063A\u064A\u0631 \u0645\u062D\u062F\u062F",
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
      approvedPermissionHours: Math.round(approvedPermissionMinutes / 60 * 100) / 100,
      overtimeHours: Math.round(overtimeMinutes / 60 * 100) / 100,
      totalWorkingHours: Math.round(workedMinutes / 60 * 100) / 100,
      attendanceRate,
      cells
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
  const averageAttendanceRate = totalEmployees > 0 ? Math.round(employeeReports.reduce((s, r) => s + r.attendanceRate, 0) / totalEmployees * 10) / 10 : 0;
  const totalLateMinAll = employeeReports.reduce((s, r) => s + r.totalLateMinutes, 0);
  const averageLatenessMinutes = totalLateArrivals > 0 ? Math.round(totalLateMinAll / totalLateArrivals) : 0;
  return {
    companyName: company?.name ?? "Vivamus",
    companyNameAr: company?.nameAr ?? company?.name ?? "\u0641\u064A\u0641\u0627\u0645\u0648\u0633",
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
      averageLatenessMinutes
    },
    employees: employeeReports
  };
}

// src/server/zktecoAdapter.ts
import net from "node:net";
import { eq as eq8 } from "drizzle-orm";
function devicesKey(companyId) {
  return `zkteco_devices_${companyId}`;
}
async function listZKTecoDevices(companyId) {
  const [row] = await db.select().from(systemConfig3).where(eq8(systemConfig3.key, devicesKey(companyId))).limit(1);
  if (!row || !Array.isArray(row.value)) return [];
  return row.value;
}
async function saveZKTecoDevices(companyId, devices) {
  const key = devicesKey(companyId);
  const existing = await db.select().from(systemConfig3).where(eq8(systemConfig3.key, key)).limit(1);
  if (existing[0]) {
    await db.update(systemConfig3).set({ value: devices, updatedAt: /* @__PURE__ */ new Date() }).where(eq8(systemConfig3.key, key));
  } else {
    await db.insert(systemConfig3).values({
      key,
      value: devices
    });
  }
}
async function upsertZKTecoDevice(companyId, input) {
  const devices = await listZKTecoDevices(companyId);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const port2 = Math.max(1, Math.min(65535, Math.round(input.port ?? 4370)));
  if (input.id) {
    const idx = devices.findIndex((d) => d.id === input.id);
    if (idx >= 0) {
      const existing = devices[idx];
      const updated = {
        ...existing,
        name: input.name.trim(),
        ip: input.ip.trim(),
        port: port2,
        commKeyConfigured: input.hasCommKey !== void 0 ? Boolean(input.hasCommKey) : existing.commKeyConfigured,
        syncMode: input.syncMode ?? existing.syncMode,
        enabled: input.enabled !== void 0 ? Boolean(input.enabled) : existing.enabled,
        updatedAt: now
      };
      devices[idx] = updated;
      await saveZKTecoDevices(companyId, devices);
      return updated;
    }
  }
  const created = {
    id: `zk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    ip: input.ip.trim(),
    port: port2,
    commKeyConfigured: Boolean(input.hasCommKey),
    syncMode: input.syncMode ?? "MANUAL_IMPORT",
    enabled: input.enabled !== false,
    lastCheckedAt: null,
    lastTcpReachable: null,
    lastStatus: "UNTESTED",
    lastMessage: null,
    createdAt: now,
    updatedAt: now
  };
  devices.push(created);
  await saveZKTecoDevices(companyId, devices);
  return created;
}
async function removeZKTecoDevice(companyId, deviceId) {
  const devices = await listZKTecoDevices(companyId);
  const filtered = devices.filter((d) => d.id !== deviceId);
  if (filtered.length === devices.length) return false;
  await saveZKTecoDevices(companyId, filtered);
  return true;
}
async function testZKTecoTcpReachability(ip, port2 = 4370, timeoutMs = 2500) {
  const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
  const startedAt = Date.now();
  return await new Promise((resolve) => {
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
      }
      resolve(res);
    };
    const socket = net.createConnection({ host: ip.trim(), port: port2 });
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => {
      const latencyMs = Date.now() - startedAt;
      finish({
        ip: ip.trim(),
        port: port2,
        reachable: true,
        latencyMs,
        protocolStatus: "SDK_BRIDGE_REQUIRED",
        message: `TCP port ${port2} is reachable (${latencyMs}ms). Binary ZKTeco pull requires ZKTeco SDK/LAN agent or CSV/JSON export import.`,
        checkedAt
      });
    });
    socket.once("timeout", () => {
      finish({
        ip: ip.trim(),
        port: port2,
        reachable: false,
        latencyMs: null,
        protocolStatus: "DEVICE_UNREACHABLE",
        message: `Connection to ${ip.trim()}:${port2} timed out after ${timeoutMs}ms.`,
        checkedAt
      });
    });
    socket.once("error", (err) => {
      finish({
        ip: ip.trim(),
        port: port2,
        reachable: false,
        latencyMs: null,
        protocolStatus: "DEVICE_UNREACHABLE",
        message: `TCP connection failed (${err.message}).`,
        checkedAt
      });
    });
  });
}
async function recordDeviceReachabilityResult(companyId, deviceId, result) {
  const devices = await listZKTecoDevices(companyId);
  const idx = devices.findIndex((d) => d.id === deviceId);
  if (idx < 0) return null;
  const updated = {
    ...devices[idx],
    lastCheckedAt: result.checkedAt,
    lastTcpReachable: result.reachable,
    lastStatus: result.protocolStatus,
    lastMessage: result.message,
    updatedAt: result.checkedAt
  };
  devices[idx] = updated;
  await saveZKTecoDevices(companyId, devices);
  return updated;
}
function resolvePunchAction(log) {
  if (log.action === "CHECK_IN" || log.action === "CHECK_OUT") {
    return log.action;
  }
  const state = String(log.punchState ?? "").trim().toUpperCase();
  if (state === "0" || state === "IN" || state === "CHECKIN" || state === "CHECK_IN" || state === "4") {
    return "CHECK_IN";
  }
  if (state === "1" || state === "OUT" || state === "CHECKOUT" || state === "CHECK_OUT" || state === "5") {
    return "CHECK_OUT";
  }
  return null;
}
async function importZKTecoLogs(params) {
  const { companyId, deviceId, actorUserId, logs } = params;
  const companyEmps = await db.select({ id: employees3.id, employeeCode: employees3.employeeCode }).from(employees3).where(eq8(employees3.companyId, companyId));
  const codeMap = new Map(companyEmps.map((e) => [e.employeeCode.trim().toUpperCase(), e.id]));
  const sortedLogs = [...logs].sort(
    (a, b) => new Date(a.timestampIso).getTime() - new Date(b.timestampIso).getTime()
  );
  const results = [];
  let importedCount = 0;
  let deduplicatedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  for (const row of sortedLogs) {
    const code = row.employeeCode.trim().toUpperCase();
    const action = resolvePunchAction(row);
    if (!action) {
      skippedCount += 1;
      results.push({
        eventId: row.eventId,
        employeeCode: code,
        action: "CHECK_IN",
        status: "SKIPPED",
        error: "Unsupported ZKTeco punch state"
      });
      continue;
    }
    const empId = codeMap.get(code);
    if (!empId) {
      failedCount += 1;
      results.push({
        eventId: row.eventId,
        employeeCode: code,
        action,
        status: "FAILED",
        error: `Unknown employee code ${code}`
      });
      continue;
    }
    const ts = new Date(row.timestampIso);
    if (Number.isNaN(ts.getTime())) {
      failedCount += 1;
      results.push({
        eventId: row.eventId,
        employeeCode: code,
        action,
        status: "FAILED",
        error: "Invalid punch timestamp"
      });
      continue;
    }
    const clientTxId = `zkteco:${deviceId}:${row.eventId.trim()}`;
    try {
      const punch = await executeAttendancePunch({
        companyId,
        employeeId: empId,
        action,
        timestamp: ts,
        syncSource: "KIOSK",
        clientTxId,
        actorUserId,
        deviceInfo: `ZKTeco (${deviceId})`
      });
      if (punch.deduplicated) {
        deduplicatedCount += 1;
        results.push({ eventId: row.eventId, employeeCode: code, action, status: "DEDUPLICATED" });
      } else {
        importedCount += 1;
        results.push({ eventId: row.eventId, employeeCode: code, action, status: "IMPORTED" });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Punch import failed";
      if (msg === "DUPLICATE_CHECK_IN" || msg === "DUPLICATE_CHECK_OUT") {
        deduplicatedCount += 1;
        results.push({ eventId: row.eventId, employeeCode: code, action, status: "DEDUPLICATED" });
      } else {
        failedCount += 1;
        results.push({ eventId: row.eventId, employeeCode: code, action, status: "FAILED", error: msg });
      }
    }
  }
  return {
    importedCount,
    deduplicatedCount,
    skippedCount,
    failedCount,
    results
  };
}

// src/server/routes/hrWorkflows.ts
var hrWorkflowsRouter = Router2();
hrWorkflowsRouter.use(requireAuth, requireCompany);
function isNotificationVisibleToUser(n, authCtx) {
  return n.targetUserId === authCtx.userId || !n.targetUserId && (n.targetRole === authCtx.role || authCtx.role === "SUPER_ADMIN" && n.targetRole === "HR_MANAGER");
}
hrWorkflowsRouter.get("/leaves", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const year = Number(req.query["year"]) || (/* @__PURE__ */ new Date()).getFullYear();
    await ensureDefaultLeaveTypes(companyId);
    const ltRows = await db.select().from(leaveTypes3).where(eq9(leaveTypes3.companyId, companyId));
    let empRows = await db.select({
      id: employees3.id,
      employeeCode: employees3.employeeCode,
      fullName: employees3.fullName,
      fullNameAr: employees3.fullNameAr,
      departmentId: employees3.departmentId
    }).from(employees3).where(eq9(employees3.companyId, companyId));
    if (authCtx.role === "EMPLOYEE") {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    } else if (authCtx.role === "SUPERVISOR") {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
    }
    const allowedIds = new Set(empRows.map((e) => e.id));
    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const ltMap = new Map(ltRows.map((lt) => [lt.id, lt]));
    const reqRows = await db.select().from(leaveRequests3).where(eq9(leaveRequests3.companyId, companyId)).orderBy(desc(leaveRequests3.createdAt));
    const balRows = await db.select().from(leaveBalances3).where(and5(eq9(leaveBalances3.companyId, companyId), eq9(leaveBalances3.year, year)));
    res.json({
      leaveTypes: ltRows,
      requests: reqRows.filter((r) => allowedIds.has(r.employeeId)).map((r) => ({
        ...r,
        employeeCode: empMap.get(r.employeeId)?.employeeCode ?? "",
        employeeName: empMap.get(r.employeeId)?.fullName ?? "",
        employeeNameAr: empMap.get(r.employeeId)?.fullNameAr ?? "",
        leaveTypeName: ltMap.get(r.leaveTypeId)?.name ?? "",
        leaveTypeNameAr: ltMap.get(r.leaveTypeId)?.nameAr ?? "",
        leaveColor: ltMap.get(r.leaveTypeId)?.color ?? "#2563EB"
      })),
      balances: balRows.filter((b) => allowedIds.has(b.employeeId)).map((b) => ({
        ...b,
        employeeCode: empMap.get(b.employeeId)?.employeeCode ?? "",
        employeeName: empMap.get(b.employeeId)?.fullName ?? "",
        employeeNameAr: empMap.get(b.employeeId)?.fullNameAr ?? empMap.get(b.employeeId)?.fullName ?? "",
        leaveTypeName: ltMap.get(b.leaveTypeId)?.name ?? "",
        leaveTypeNameAr: ltMap.get(b.leaveTypeId)?.nameAr ?? ltMap.get(b.leaveTypeId)?.name ?? "",
        remainingDays: Number(b.initialDays) + Number(b.accumulatedDays) - Number(b.usedDays)
      }))
    });
  } catch (err) {
    console.error("Leaves GET error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to load leave records" });
  }
});
var leaveReqSchema = z2.object({
  employeeId: z2.number().int().positive().optional(),
  leaveTypeId: z2.number().int().positive(),
  startDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z2.string().min(3).max(400),
  attachmentName: z2.string().max(160).optional()
});
hrWorkflowsRouter.post("/leaves/requests", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const parsed = leaveReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid leave request payload" });
      return;
    }
    const d = parsed.data;
    if (authCtx.role === "EMPLOYEE" && d.employeeId && d.employeeId !== authCtx.employeeId) {
      res.status(403).json({ error: "Forbidden: Cannot submit leave requests for another employee" });
      return;
    }
    const targetEmpId = authCtx.role === "EMPLOYEE" ? authCtx.employeeId : d.employeeId ?? authCtx.employeeId;
    if (!targetEmpId) {
      res.status(400).json({ error: "Employee is required" });
      return;
    }
    const [emp] = await db.select().from(employees3).where(and5(eq9(employees3.id, targetEmpId), eq9(employees3.companyId, companyId))).limit(1);
    if (!emp) {
      res.status(404).json({ error: "Employee not found in this company" });
      return;
    }
    if (authCtx.role === "SUPERVISOR" && emp.departmentId !== authCtx.supervisorDepartmentId) {
      res.status(403).json({ error: "Forbidden: Target employee is outside your assigned department" });
      return;
    }
    const [lt] = await db.select({ id: leaveTypes3.id }).from(leaveTypes3).where(and5(eq9(leaveTypes3.id, d.leaveTypeId), eq9(leaveTypes3.companyId, companyId))).limit(1);
    if (!lt) {
      res.status(400).json({ error: "Invalid leave type for this company" });
      return;
    }
    const startMs = (/* @__PURE__ */ new Date(`${d.startDate}T00:00:00Z`)).getTime();
    const endMs = (/* @__PURE__ */ new Date(`${d.endDate}T00:00:00Z`)).getTime();
    if (endMs < startMs) {
      res.status(400).json({ error: "End date cannot be earlier than start date" });
      return;
    }
    const totalDays = Math.floor((endMs - startMs) / 864e5) + 1;
    const [created] = await db.insert(leaveRequests3).values({
      companyId,
      employeeId: targetEmpId,
      leaveTypeId: d.leaveTypeId,
      startDate: d.startDate,
      endDate: d.endDate,
      totalDays: totalDays.toFixed(2),
      reason: d.reason,
      attachmentName: d.attachmentName || null,
      status: "PENDING"
    }).returning();
    await createNotification({
      companyId,
      targetRole: "HR_MANAGER",
      title: `New leave request from ${emp.fullName}`,
      titleAr: `\u0637\u0644\u0628 \u0625\u062C\u0627\u0632\u0629 \u062C\u062F\u064A\u062F \u0645\u0646 ${emp.fullNameAr || emp.fullName}`,
      message: `${totalDays} day(s) requested from ${d.startDate} to ${d.endDate}.`,
      messageAr: `\u0637\u0644\u0628 ${totalDays} \u064A\u0648\u0645 \u0645\u0646 ${d.startDate} \u0625\u0644\u0649 ${d.endDate}.`,
      category: "LEAVE",
      referenceType: "leave_request",
      referenceId: created?.id
    });
    res.status(201).json({ request: created });
  } catch (err) {
    console.error("Leave request create error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to submit leave request" });
  }
});
hrWorkflowsRouter.patch("/leaves/requests/:id/review", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const reqId = Number(req.params["id"]);
    const b = req.body;
    const nextStatus = b.status;
    if (!nextStatus || !["APPROVED", "REJECTED", "CANCELLED"].includes(nextStatus)) {
      res.status(400).json({ error: "Invalid review status" });
      return;
    }
    const [existing] = await db.select().from(leaveRequests3).where(and5(eq9(leaveRequests3.id, reqId), eq9(leaveRequests3.companyId, companyId))).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Leave request not found" });
      return;
    }
    if (authCtx.role === "EMPLOYEE") {
      if (existing.employeeId !== authCtx.employeeId || nextStatus !== "CANCELLED" || existing.status !== "PENDING") {
        res.status(403).json({ error: "Forbidden: Only HR or Supervisors can approve or reject leave requests" });
        return;
      }
    } else if (authCtx.role === "SUPERVISOR") {
      const [targetEmp] = await db.select({ departmentId: employees3.departmentId }).from(employees3).where(and5(eq9(employees3.id, existing.employeeId), eq9(employees3.companyId, companyId))).limit(1);
      if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
        res.status(403).json({ error: "Forbidden: Leave request belongs to another department" });
        return;
      }
      if (existing.employeeId === authCtx.employeeId && nextStatus !== "CANCELLED") {
        res.status(403).json({ error: "Forbidden: Supervisors cannot approve or reject their own leave request" });
        return;
      }
    }
    const prevStatus = existing.status;
    const year = Number(existing.startDate.slice(0, 4));
    const daysNum = Number(existing.totalDays);
    const updated = await runInDbTransaction(async () => {
      if (prevStatus !== "APPROVED" && nextStatus === "APPROVED") {
        const [bal] = await db.select().from(leaveBalances3).where(
          and5(
            eq9(leaveBalances3.employeeId, existing.employeeId),
            eq9(leaveBalances3.leaveTypeId, existing.leaveTypeId),
            eq9(leaveBalances3.year, year)
          )
        ).limit(1);
        if (bal) {
          const newUsed = Number(bal.usedDays) + daysNum;
          await db.update(leaveBalances3).set({ usedDays: newUsed.toFixed(2), updatedAt: /* @__PURE__ */ new Date() }).where(eq9(leaveBalances3.id, bal.id));
        }
      } else if (prevStatus === "APPROVED" && nextStatus === "CANCELLED") {
        const [bal] = await db.select().from(leaveBalances3).where(
          and5(
            eq9(leaveBalances3.employeeId, existing.employeeId),
            eq9(leaveBalances3.leaveTypeId, existing.leaveTypeId),
            eq9(leaveBalances3.year, year)
          )
        ).limit(1);
        if (bal) {
          const newUsed = Math.max(0, Number(bal.usedDays) - daysNum);
          await db.update(leaveBalances3).set({ usedDays: newUsed.toFixed(2), updatedAt: /* @__PURE__ */ new Date() }).where(eq9(leaveBalances3.id, bal.id));
        }
      }
      const [saved] = await db.update(leaveRequests3).set({
        status: nextStatus,
        reviewedByUserId: authCtx.userId,
        reviewedAt: /* @__PURE__ */ new Date(),
        reviewNotes: b.reviewNotes || null
      }).where(eq9(leaveRequests3.id, reqId)).returning();
      return saved;
    });
    const [linkedUser] = await db.select().from(users3).where(and5(eq9(users3.employeeId, existing.employeeId), eq9(users3.companyId, companyId))).limit(1);
    if (linkedUser && nextStatus !== "CANCELLED") {
      await createNotification({
        companyId,
        targetUserId: linkedUser.id,
        title: `Leave request ${nextStatus.toLowerCase()}`,
        titleAr: nextStatus === "APPROVED" ? "\u062A\u0645\u062A \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629 \u0639\u0644\u0649 \u0637\u0644\u0628 \u0627\u0644\u0625\u062C\u0627\u0632\u0629" : "\u062A\u0645 \u0631\u0641\u0636 \u0637\u0644\u0628 \u0627\u0644\u0625\u062C\u0627\u0632\u0629",
        message: `Your leave request (${existing.startDate} to ${existing.endDate}) was ${nextStatus.toLowerCase()}.`,
        messageAr: `\u0637\u0644\u0628 \u0627\u0644\u0625\u062C\u0627\u0632\u0629 \u0645\u0646 ${existing.startDate} \u0625\u0644\u0649 ${existing.endDate}: ${nextStatus === "APPROVED" ? "\u0645\u0642\u0628\u0648\u0644" : "\u0645\u0631\u0641\u0648\u0636"}.`,
        category: "LEAVE",
        referenceType: "leave_request",
        referenceId: reqId
      });
    }
    await recordAudit({
      companyId,
      actorUserId: authCtx.userId,
      actorName: authCtx.displayName,
      action: `LEAVE_${nextStatus}`,
      entityType: "leave_request",
      entityId: reqId,
      oldValues: { status: prevStatus },
      newValues: { status: nextStatus },
      reason: b.reviewNotes || null,
      ipAddress: req.ip
    });
    res.json({ request: updated });
  } catch (err) {
    console.error("Leave review error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to update leave request" });
  }
});
hrWorkflowsRouter.get("/permissions", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    let empRows = await db.select({
      id: employees3.id,
      employeeCode: employees3.employeeCode,
      fullName: employees3.fullName,
      fullNameAr: employees3.fullNameAr,
      departmentId: employees3.departmentId
    }).from(employees3).where(eq9(employees3.companyId, companyId));
    if (authCtx.role === "EMPLOYEE") {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    } else if (authCtx.role === "SUPERVISOR") {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
    }
    const allowedIds = new Set(empRows.map((e) => e.id));
    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const reqRows = await db.select().from(permissionRequests3).where(eq9(permissionRequests3.companyId, companyId)).orderBy(desc(permissionRequests3.createdAt));
    res.json({
      permissions: reqRows.filter((r) => allowedIds.has(r.employeeId)).map((r) => ({
        ...r,
        employeeCode: empMap.get(r.employeeId)?.employeeCode ?? "",
        employeeName: empMap.get(r.employeeId)?.fullName ?? "",
        employeeNameAr: empMap.get(r.employeeId)?.fullNameAr ?? ""
      }))
    });
  } catch (err) {
    console.error("Permissions GET error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to load permissions" });
  }
});
var permReqSchema = z2.object({
  employeeId: z2.number().int().positive().optional(),
  permissionDate: z2.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  permissionType: z2.enum(["PERSONAL", "MEDICAL", "LATE_ARRIVAL", "EARLY_DEPARTURE", "WORK_ERRAND"]),
  startTime: z2.string().regex(/^\d{2}:\d{2}$/),
  endTime: z2.string().regex(/^\d{2}:\d{2}$/),
  reason: z2.string().min(3).max(300)
});
hrWorkflowsRouter.post("/permissions", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const parsed = permReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid permission request data" });
      return;
    }
    const d = parsed.data;
    if (authCtx.role === "EMPLOYEE" && d.employeeId && d.employeeId !== authCtx.employeeId) {
      res.status(403).json({ error: "Forbidden: Cannot submit permission requests for another employee" });
      return;
    }
    const targetEmpId = authCtx.role === "EMPLOYEE" ? authCtx.employeeId : d.employeeId ?? authCtx.employeeId;
    if (!targetEmpId) {
      res.status(400).json({ error: "Employee is required" });
      return;
    }
    const [emp] = await db.select().from(employees3).where(and5(eq9(employees3.id, targetEmpId), eq9(employees3.companyId, companyId))).limit(1);
    if (!emp) {
      res.status(404).json({ error: "Employee not found in this company" });
      return;
    }
    if (authCtx.role === "SUPERVISOR" && emp.departmentId !== authCtx.supervisorDepartmentId) {
      res.status(403).json({ error: "Forbidden: Target employee is outside your assigned department" });
      return;
    }
    const [sh, sm] = d.startTime.split(":").map(Number);
    const [eh, em] = d.endTime.split(":").map(Number);
    const durationMinutes = eh * 60 + em - (sh * 60 + sm);
    if (durationMinutes <= 0) {
      res.status(400).json({ error: "End time must be after start time" });
      return;
    }
    const [created] = await db.insert(permissionRequests3).values({
      companyId,
      employeeId: targetEmpId,
      permissionDate: d.permissionDate,
      permissionType: d.permissionType,
      startTime: d.startTime,
      endTime: d.endTime,
      durationMinutes,
      reason: d.reason,
      status: "PENDING"
    }).returning();
    await createNotification({
      companyId,
      targetRole: "HR_MANAGER",
      title: `New permission request from ${emp.fullName}`,
      titleAr: `\u0637\u0644\u0628 \u0625\u0630\u0646 \u062C\u062F\u064A\u062F \u0645\u0646 ${emp.fullNameAr || emp.fullName}`,
      message: `${d.permissionType} on ${d.permissionDate} (${d.startTime} - ${d.endTime}).`,
      messageAr: `${d.permissionType} \u0628\u062A\u0627\u0631\u064A\u062E ${d.permissionDate} (${d.startTime} - ${d.endTime}).`,
      category: "PERMISSION",
      referenceType: "permission_request",
      referenceId: created?.id
    });
    res.status(201).json({ permission: created });
  } catch (err) {
    console.error("Create permission error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to submit permission request" });
  }
});
hrWorkflowsRouter.patch(
  "/permissions/:id/review",
  requireRole("SUPER_ADMIN", "HR_MANAGER", "SUPERVISOR"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: "Forbidden: Supervisor account has no assigned department" });
        return;
      }
      const companyId = authCtx.companyId;
      const id = Number(req.params["id"]);
      const b = req.body;
      if (!b.status || !["APPROVED", "REJECTED"].includes(b.status)) {
        res.status(400).json({ error: "Invalid status" });
        return;
      }
      const [existing] = await db.select().from(permissionRequests3).where(and5(eq9(permissionRequests3.id, id), eq9(permissionRequests3.companyId, companyId))).limit(1);
      if (!existing) {
        res.status(404).json({ error: "Permission request not found" });
        return;
      }
      if (authCtx.role === "SUPERVISOR") {
        const [targetEmp] = await db.select({ departmentId: employees3.departmentId }).from(employees3).where(and5(eq9(employees3.id, existing.employeeId), eq9(employees3.companyId, companyId))).limit(1);
        if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: "Forbidden: Permission request belongs to another department" });
          return;
        }
        if (existing.employeeId === authCtx.employeeId) {
          res.status(403).json({ error: "Forbidden: Supervisors cannot review their own permission request" });
          return;
        }
      }
      const [updated] = await db.update(permissionRequests3).set({
        status: b.status,
        reviewedByUserId: authCtx.userId,
        reviewedAt: /* @__PURE__ */ new Date(),
        reviewNotes: b.reviewNotes || null
      }).where(and5(eq9(permissionRequests3.id, id), eq9(permissionRequests3.companyId, companyId))).returning();
      if (!updated) {
        res.status(404).json({ error: "Permission request not found" });
        return;
      }
      const [linkedUser] = await db.select().from(users3).where(and5(eq9(users3.employeeId, updated.employeeId), eq9(users3.companyId, companyId))).limit(1);
      if (linkedUser) {
        await createNotification({
          companyId,
          targetUserId: linkedUser.id,
          title: `Permission request ${b.status.toLowerCase()}`,
          titleAr: b.status === "APPROVED" ? "\u062A\u0645\u062A \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629 \u0639\u0644\u0649 \u0627\u0644\u0625\u0630\u0646" : "\u062A\u0645 \u0631\u0641\u0636 \u0637\u0644\u0628 \u0627\u0644\u0625\u0630\u0646",
          message: `Your permission on ${updated.permissionDate} (${updated.startTime}-${updated.endTime}) was ${b.status.toLowerCase()}.`,
          messageAr: `\u0637\u0644\u0628 \u0627\u0644\u0625\u0630\u0646 \u0628\u062A\u0627\u0631\u064A\u062E ${updated.permissionDate}: ${b.status === "APPROVED" ? "\u0645\u0642\u0628\u0648\u0644" : "\u0645\u0631\u0641\u0648\u0636"}.`,
          category: "PERMISSION"
        });
      }
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: `PERMISSION_${b.status}`,
        entityType: "permission_request",
        entityId: id,
        newValues: { status: b.status },
        ipAddress: req.ip
      });
      res.json({ permission: updated });
    } catch (err) {
      console.error("Permission review error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to update permission request" });
    }
  }
);
hrWorkflowsRouter.get("/holidays", async (req, res) => {
  try {
    const companyId = req.auth.companyId;
    const rows = await db.select().from(holidays3).where(eq9(holidays3.companyId, companyId)).orderBy(holidays3.holidayDate);
    res.json({ holidays: rows });
  } catch (err) {
    console.error("Holidays GET error:", err);
    res.status(500).json({ error: "Failed to load holidays" });
  }
});
hrWorkflowsRouter.post(
  "/holidays",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const b = req.body;
      if (!b.name || !b.holidayDate) {
        res.status(400).json({ error: "Holiday name and date are required" });
        return;
      }
      const [created] = await db.insert(holidays3).values({
        companyId,
        name: b.name.trim(),
        nameAr: b.nameAr?.trim() || b.name.trim(),
        holidayDate: b.holidayDate,
        holidayType: b.holidayType || "OFFICIAL",
        departmentId: b.departmentId ?? null,
        isRecurring: Boolean(b.isRecurring),
        notes: b.notes || null
      }).returning();
      res.status(201).json({ holiday: created });
    } catch (err) {
      console.error("Create holiday error:", err);
      res.status(500).json({ error: "Failed to create holiday" });
    }
  }
);
hrWorkflowsRouter.delete(
  "/holidays/:id",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const id = Number(req.params["id"]);
      await db.delete(holidays3).where(and5(eq9(holidays3.id, id), eq9(holidays3.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error("Delete holiday error:", err);
      res.status(500).json({ error: "Failed to delete holiday" });
    }
  }
);
hrWorkflowsRouter.get("/reports/monthly", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const now = /* @__PURE__ */ new Date();
    const year = Number(req.query["year"]) || now.getFullYear();
    const month = Number(req.query["month"]) || now.getMonth() + 1;
    const requestedDeptId = req.query["departmentId"] ? Number(req.query["departmentId"]) : void 0;
    const requestedEmpId = req.query["employeeId"] ? Number(req.query["employeeId"]) : void 0;
    const shiftId = req.query["shiftId"] ? Number(req.query["shiftId"]) : void 0;
    let departmentId = requestedDeptId;
    let employeeId = requestedEmpId;
    if (authCtx.role === "EMPLOYEE") {
      if (requestedDeptId) {
        res.status(403).json({ error: "Forbidden: Department reports are restricted" });
        return;
      }
      if (!requestedEmpId) {
        res.status(403).json({ error: "Forbidden: Company-wide monthly reports are restricted" });
        return;
      }
      if (requestedEmpId !== authCtx.employeeId) {
        res.status(403).json({ error: "Forbidden: Cannot view another employee monthly report" });
        return;
      }
      employeeId = authCtx.employeeId;
    } else if (authCtx.role === "SUPERVISOR") {
      if (requestedDeptId && requestedDeptId !== authCtx.supervisorDepartmentId) {
        res.status(403).json({ error: "Forbidden: Cannot access monthly report for another department" });
        return;
      }
      if (requestedEmpId) {
        const [targetEmp] = await db.select({ departmentId: employees3.departmentId }).from(employees3).where(and5(eq9(employees3.id, requestedEmpId), eq9(employees3.companyId, companyId))).limit(1);
        if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: "Forbidden: Employee is outside your assigned department" });
          return;
        }
      }
      departmentId = authCtx.supervisorDepartmentId;
    }
    const report = await generateMonthlyReport({
      companyId,
      year,
      month,
      departmentId,
      employeeId,
      shiftId
    });
    res.json(report);
  } catch (err) {
    console.error("Monthly report error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to generate monthly report" });
  }
});
hrWorkflowsRouter.post(
  "/reports/close-month",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const year = Number(req.body?.year);
      const month = Number(req.body?.month);
      if (!year || !month) {
        res.status(400).json({ error: "Year and month are required" });
        return;
      }
      const existing = await db.select().from(monthlyClosings3).where(
        and5(
          eq9(monthlyClosings3.companyId, companyId),
          eq9(monthlyClosings3.year, year),
          eq9(monthlyClosings3.month, month)
        )
      );
      const nextVersion = existing.length > 0 ? Math.max(...existing.map((e) => e.version)) + 1 : 1;
      const reportSnapshot = await generateMonthlyReport({ companyId, year, month });
      const [closed] = await db.insert(monthlyClosings3).values({
        companyId,
        year,
        month,
        status: "CLOSED",
        closedByUserId: authCtx.userId,
        snapshotSummary: reportSnapshot.summary,
        version: nextVersion
      }).returning();
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "MONTH_CLOSED",
        entityType: "monthly_closing",
        entityId: `${year}-${month}-v${nextVersion}`,
        newValues: reportSnapshot.summary,
        ipAddress: req.ip
      });
      res.json({ closing: closed });
    } catch (err) {
      console.error("Close month error:", err);
      res.status(500).json({ error: "Failed to close month" });
    }
  }
);
hrWorkflowsRouter.post(
  "/reports/reopen-month",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const year = Number(req.body?.year);
      const month = Number(req.body?.month);
      const reason = String(req.body?.reason || "").trim();
      if (!year || !month || reason.length < 3) {
        res.status(400).json({ error: "Year, month, and a reopen reason are required" });
        return;
      }
      const existing = await db.select().from(monthlyClosings3).where(
        and5(
          eq9(monthlyClosings3.companyId, companyId),
          eq9(monthlyClosings3.year, year),
          eq9(monthlyClosings3.month, month)
        )
      );
      const latest = existing.sort((a, b) => b.version - a.version)[0];
      if (!latest) {
        res.status(404).json({ error: "No closed report found for this period" });
        return;
      }
      const [reopened] = await db.update(monthlyClosings3).set({
        status: "REOPENED",
        reopenedByUserId: authCtx.userId,
        reopenedAt: /* @__PURE__ */ new Date(),
        reopenReason: reason
      }).where(eq9(monthlyClosings3.id, latest.id)).returning();
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "MONTH_REOPENED",
        entityType: "monthly_closing",
        entityId: `${year}-${month}-v${latest.version}`,
        reason,
        ipAddress: req.ip
      });
      res.json({ closing: reopened });
    } catch (err) {
      console.error("Reopen month error:", err);
      res.status(500).json({ error: "Failed to reopen month" });
    }
  }
);
hrWorkflowsRouter.get("/notifications", async (req, res) => {
  try {
    const authCtx = req.auth;
    const companyId = authCtx.companyId;
    const allRows = await db.select().from(notifications3).where(eq9(notifications3.companyId, companyId)).orderBy(desc(notifications3.createdAt)).limit(100);
    const visible = allRows.filter((n) => isNotificationVisibleToUser(n, authCtx));
    res.json({ notifications: visible });
  } catch (err) {
    console.error("Notifications GET error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to load notifications" });
  }
});
hrWorkflowsRouter.patch("/notifications/:id/read", async (req, res) => {
  try {
    const authCtx = req.auth;
    const companyId = authCtx.companyId;
    const id = Number(req.params["id"]);
    const [notif] = await db.select().from(notifications3).where(and5(eq9(notifications3.id, id), eq9(notifications3.companyId, companyId))).limit(1);
    if (!notif) {
      res.status(404).json({ error: "Notification not found" });
      return;
    }
    if (!isNotificationVisibleToUser(notif, authCtx)) {
      res.status(403).json({ error: "Forbidden: Notification does not belong to you" });
      return;
    }
    await db.update(notifications3).set({ isRead: true }).where(and5(eq9(notifications3.id, id), eq9(notifications3.companyId, companyId)));
    res.json({ ok: true });
  } catch (err) {
    console.error("Mark notification read error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to update notification" });
  }
});
hrWorkflowsRouter.post("/notifications/read-all", async (req, res) => {
  try {
    const authCtx = req.auth;
    const companyId = authCtx.companyId;
    const unreadRows = await db.select().from(notifications3).where(and5(eq9(notifications3.companyId, companyId), eq9(notifications3.isRead, false)));
    const visibleIds = unreadRows.filter((n) => isNotificationVisibleToUser(n, authCtx)).map((n) => n.id);
    if (visibleIds.length > 0) {
      await db.update(notifications3).set({ isRead: true }).where(and5(eq9(notifications3.companyId, companyId), inArray(notifications3.id, visibleIds)));
    }
    res.json({ ok: true, updatedCount: visibleIds.length });
  } catch (err) {
    console.error("Mark all notifications read error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to update notifications" });
  }
});
var VALID_ROLES_ENUM = ["SUPER_ADMIN", "HR_MANAGER", "SUPERVISOR", "EMPLOYEE"];
hrWorkflowsRouter.get(
  "/users",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const rows = await db.select({
        id: users3.id,
        uid: users3.uid,
        companyId: users3.companyId,
        email: users3.email,
        displayName: users3.displayName,
        role: users3.role,
        employeeId: users3.employeeId,
        supervisorDepartmentId: users3.supervisorDepartmentId,
        isActive: users3.isActive,
        lastLoginAt: users3.lastLoginAt,
        createdAt: users3.createdAt
      }).from(users3).where(eq9(users3.companyId, companyId));
      res.json({ users: rows });
    } catch (err) {
      console.error("Users GET error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load users" });
    }
  }
);
hrWorkflowsRouter.post(
  "/users",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const b = req.body;
      if (!b.email || !b.displayName || !b.role || !b.password) {
        res.status(400).json({ error: "Email, display name, role, and password are required" });
        return;
      }
      if (!VALID_ROLES_ENUM.includes(b.role)) {
        res.status(400).json({ error: "Invalid user role" });
        return;
      }
      if (b.password.length < 6) {
        res.status(400).json({ error: "Password must be at least 6 characters" });
        return;
      }
      const normalizedEmail = b.email.trim().toLowerCase();
      const dup = await db.select({ id: users3.id }).from(users3).where(eq9(users3.email, normalizedEmail)).limit(1);
      if (dup[0]) {
        res.status(409).json({ error: "A user with this email already exists" });
        return;
      }
      if (b.role === "SUPERVISOR" && !b.supervisorDepartmentId) {
        res.status(400).json({ error: "Supervisor accounts require an assigned department" });
        return;
      }
      if (b.supervisorDepartmentId) {
        const [dept] = await db.select({ id: departments3.id }).from(departments3).where(and5(eq9(departments3.id, b.supervisorDepartmentId), eq9(departments3.companyId, companyId))).limit(1);
        if (!dept) {
          res.status(400).json({ error: "Assigned department does not belong to this company" });
          return;
        }
      }
      const [created] = await db.insert(users3).values({
        uid: `usr:${companyId}:${Date.now()}`,
        companyId,
        email: normalizedEmail,
        displayName: b.displayName.trim(),
        role: b.role,
        passwordHash: hashSecret(b.password),
        supervisorDepartmentId: b.supervisorDepartmentId ?? null,
        isActive: true
      }).returning({
        id: users3.id,
        email: users3.email,
        displayName: users3.displayName,
        role: users3.role,
        supervisorDepartmentId: users3.supervisorDepartmentId,
        isActive: users3.isActive
      });
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "USER_CREATED",
        entityType: "user",
        entityId: created?.id ?? 0,
        newValues: { email: created?.email, role: created?.role },
        ipAddress: req.ip
      });
      res.status(201).json({ user: created });
    } catch (err) {
      console.error("Create user error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to create user" });
    }
  }
);
hrWorkflowsRouter.patch(
  "/users/:id",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const userId = Number(req.params["id"]);
      const b = req.body;
      const [existing] = await db.select().from(users3).where(and5(eq9(users3.id, userId), eq9(users3.companyId, companyId))).limit(1);
      if (!existing) {
        res.status(404).json({ error: "User not found" });
        return;
      }
      if (b.role && !VALID_ROLES_ENUM.includes(b.role)) {
        res.status(400).json({ error: "Invalid user role" });
        return;
      }
      const nextRole = b.role ?? existing.role;
      const nextDeptId = b.supervisorDepartmentId !== void 0 ? b.supervisorDepartmentId : existing.supervisorDepartmentId;
      if (nextRole === "SUPERVISOR" && !nextDeptId) {
        res.status(400).json({ error: "Supervisor accounts require an assigned department" });
        return;
      }
      if (typeof nextDeptId === "number") {
        const [dept] = await db.select({ id: departments3.id }).from(departments3).where(and5(eq9(departments3.id, nextDeptId), eq9(departments3.companyId, companyId))).limit(1);
        if (!dept) {
          res.status(400).json({ error: "Assigned department does not belong to this company" });
          return;
        }
      }
      const updateData = {};
      if (b.role) updateData["role"] = b.role;
      if (typeof b.isActive === "boolean") updateData["isActive"] = b.isActive;
      if (b.supervisorDepartmentId !== void 0) updateData["supervisorDepartmentId"] = b.supervisorDepartmentId;
      let passwordChanged = false;
      let newPasswordHash = null;
      if (b.password !== void 0) {
        if (b.password.length < 6) {
          res.status(400).json({ error: "Password must be at least 6 characters" });
          return;
        }
        newPasswordHash = hashSecret(b.password);
        updateData["passwordHash"] = newPasswordHash;
        passwordChanged = true;
      }
      if (Object.keys(updateData).length === 0) {
        res.status(400).json({ error: "No valid update fields provided" });
        return;
      }
      const updated = await runInDbTransaction(async () => {
        const [saved] = await db.update(users3).set(updateData).where(and5(eq9(users3.id, userId), eq9(users3.companyId, companyId))).returning({
          id: users3.id,
          email: users3.email,
          displayName: users3.displayName,
          role: users3.role,
          supervisorDepartmentId: users3.supervisorDepartmentId,
          isActive: users3.isActive,
          employeeId: users3.employeeId
        });
        if (saved && newPasswordHash && saved.employeeId && saved.role === "EMPLOYEE") {
          await db.update(employees3).set({ pinHash: newPasswordHash, updatedAt: /* @__PURE__ */ new Date() }).where(and5(eq9(employees3.id, saved.employeeId), eq9(employees3.companyId, companyId)));
        }
        return saved;
      });
      const securitySensitiveChange = b.role !== void 0 || b.isActive !== void 0 || b.supervisorDepartmentId !== void 0 || passwordChanged;
      if (securitySensitiveChange) {
        await revokeUserSessions(userId);
      }
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: b.role && b.role !== existing.role ? "USER_ROLE_CHANGED" : "USER_UPDATED",
        entityType: "user",
        entityId: userId,
        oldValues: {
          role: existing.role,
          isActive: existing.isActive,
          supervisorDepartmentId: existing.supervisorDepartmentId
        },
        newValues: {
          role: updated?.role,
          isActive: updated?.isActive,
          supervisorDepartmentId: updated?.supervisorDepartmentId,
          passwordUpdated: passwordChanged
        },
        ipAddress: req.ip
      });
      res.json({ user: updated });
    } catch (err) {
      console.error("Update user error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to update user" });
    }
  }
);
hrWorkflowsRouter.get(
  "/audit-logs",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const rows = await db.select().from(auditLogs3).where(eq9(auditLogs3.companyId, companyId)).orderBy(desc(auditLogs3.createdAt)).limit(200);
      res.json({ logs: rows });
    } catch (err) {
      console.error("Audit logs error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load audit logs" });
    }
  }
);
hrWorkflowsRouter.get(
  "/settings/company",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const [company] = await db.select().from(companies3).where(eq9(companies3.id, companyId)).limit(1);
      const [settings] = await db.select().from(companySettings3).where(eq9(companySettings3.companyId, companyId)).limit(1);
      res.json({ company, settings });
    } catch (err) {
      console.error("Company settings GET error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load company settings" });
    }
  }
);
hrWorkflowsRouter.patch(
  "/settings/company",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const b = req.body;
      const compUpdate = {};
      if (typeof b["name"] === "string") compUpdate["name"] = b["name"];
      if (typeof b["nameAr"] === "string") compUpdate["nameAr"] = b["nameAr"];
      if (typeof b["address"] === "string") compUpdate["address"] = b["address"];
      if (typeof b["phone"] === "string") compUpdate["phone"] = b["phone"];
      if (typeof b["email"] === "string") compUpdate["email"] = b["email"];
      if (typeof b["timezone"] === "string") compUpdate["timezone"] = b["timezone"];
      if (Object.keys(compUpdate).length > 0) {
        await db.update(companies3).set(compUpdate).where(eq9(companies3.id, companyId));
      }
      const settUpdate = { updatedAt: /* @__PURE__ */ new Date() };
      if (Array.isArray(b["workingDays"])) settUpdate["workingDays"] = b["workingDays"];
      if (b["standardDailyHours"] !== void 0) settUpdate["standardDailyHours"] = Number(b["standardDailyHours"]).toFixed(2);
      if (b["defaultGraceMinutes"] !== void 0) settUpdate["defaultGraceMinutes"] = Number(b["defaultGraceMinutes"]);
      if (b["defaultBreakMinutes"] !== void 0) settUpdate["defaultBreakMinutes"] = Number(b["defaultBreakMinutes"]);
      if (b["overtimeThresholdMinutes"] !== void 0) settUpdate["overtimeThresholdMinutes"] = Number(b["overtimeThresholdMinutes"]);
      if (b["overtimeMultiplier"] !== void 0) settUpdate["overtimeMultiplier"] = Number(b["overtimeMultiplier"]).toFixed(2);
      if (b["maxMonthlyPermissionHours"] !== void 0) settUpdate["maxMonthlyPermissionHours"] = Number(b["maxMonthlyPermissionHours"]);
      if (b["monthlyClosingDay"] !== void 0) settUpdate["monthlyClosingDay"] = Number(b["monthlyClosingDay"]);
      if (typeof b["requireReasonForCorrection"] === "boolean") settUpdate["requireReasonForCorrection"] = b["requireReasonForCorrection"];
      if (typeof b["kioskEnabled"] === "boolean") settUpdate["kioskEnabled"] = b["kioskEnabled"];
      await db.update(companySettings3).set(settUpdate).where(eq9(companySettings3.companyId, companyId));
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "COMPANY_SETTINGS_UPDATED",
        entityType: "company_settings",
        entityId: companyId,
        newValues: b,
        ipAddress: req.ip
      });
      const [company] = await db.select().from(companies3).where(eq9(companies3.id, companyId)).limit(1);
      const [settings] = await db.select().from(companySettings3).where(eq9(companySettings3.companyId, companyId)).limit(1);
      res.json({ company, settings });
    } catch (err) {
      console.error("Update company settings error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to save company settings" });
    }
  }
);
hrWorkflowsRouter.get(
  "/settings/system",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const [company] = await db.select().from(companies3).where(eq9(companies3.id, companyId)).limit(1);
      const allConfigs = await db.select().from(systemConfig3);
      const configs = allConfigs.filter((c) => !c.key.startsWith("session_"));
      const authorizedCompanies = await db.select({
        id: companies3.id,
        name: companies3.name,
        nameAr: companies3.nameAr,
        slug: companies3.slug,
        subscriptionTier: companies3.subscriptionTier,
        licenseStatus: companies3.licenseStatus,
        timezone: companies3.timezone,
        isDemoData: companies3.isDemoData
      }).from(companies3).where(eq9(companies3.id, companyId));
      const companyEmployees = await db.select({ id: employees3.id, status: employees3.status }).from(employees3).where(eq9(employees3.companyId, companyId));
      const activeEmployeeCount = companyEmployees.filter((e) => e.status === "ACTIVE").length;
      const licenseValidation = company ? await validateCompanyLicense(company, activeEmployeeCount) : null;
      res.json({
        company,
        configs,
        companies: authorizedCompanies,
        databaseEngine: isSqliteMode ? "sqlite" : "postgresql",
        licenseServerConfigured: Boolean(process.env["LICENSE_SERVER_URL"]),
        licenseValidation
      });
    } catch (err) {
      console.error("System settings GET error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load system settings" });
    }
  }
);
var licenseActivateSchema = z2.object({
  mode: z2.enum(["STANDALONE", "SIGNED_KEY"]).default("SIGNED_KEY"),
  licenseKey: z2.string().max(4e3).optional()
});
hrWorkflowsRouter.post(
  "/settings/license/activate",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const parsed = licenseActivateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid license activation request" });
        return;
      }
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const deviceId = await getOrCreateInstallationDeviceId();
      const companyEmployees = await db.select({ id: employees3.id, status: employees3.status }).from(employees3).where(eq9(employees3.companyId, companyId));
      const activeEmployeeCount = companyEmployees.filter((e) => e.status === "ACTIVE").length;
      if (parsed.data.mode === "STANDALONE") {
        const localKey = generateStandaloneLicenseKey(companyId, deviceId);
        await db.update(companies3).set({
          licenseKey: localKey,
          licenseStatus: "ACTIVE",
          subscriptionTier: "ENTERPRISE",
          trialEndsAt: null
        }).where(eq9(companies3.id, companyId));
        await recordAudit({
          companyId,
          actorUserId: authCtx.userId,
          actorName: authCtx.displayName,
          action: "LICENSE_STANDALONE_ENABLED",
          entityType: "company",
          entityId: companyId,
          newValues: { mode: "OFFLINE_STANDALONE", deviceId },
          ipAddress: req.ip
        });
        const [updated2] = await db.select().from(companies3).where(eq9(companies3.id, companyId)).limit(1);
        const licenseValidation2 = updated2 ? await validateCompanyLicense(updated2, activeEmployeeCount) : null;
        res.json({ ok: true, licenseValidation: licenseValidation2 });
        return;
      }
      const key = parsed.data.licenseKey?.trim();
      if (!key) {
        res.status(400).json({ error: "License key is required" });
        return;
      }
      const verification = verifyOfflineSignedLicense(key, deviceId, activeEmployeeCount);
      if (!verification.valid) {
        res.status(400).json({ error: verification.message, licenseValidation: verification });
        return;
      }
      await db.update(companies3).set({
        licenseKey: key,
        licenseStatus: verification.status,
        subscriptionTier: verification.tier,
        trialEndsAt: verification.expiresAt ? new Date(verification.expiresAt) : null
      }).where(eq9(companies3.id, companyId));
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "LICENSE_ACTIVATED",
        entityType: "company",
        entityId: companyId,
        newValues: {
          mode: verification.mode,
          tier: verification.tier,
          expiresAt: verification.expiresAt,
          deviceId
        },
        ipAddress: req.ip
      });
      const [updated] = await db.select().from(companies3).where(eq9(companies3.id, companyId)).limit(1);
      const licenseValidation = updated ? await validateCompanyLicense(updated, activeEmployeeCount) : null;
      res.json({ ok: true, licenseValidation });
    } catch (err) {
      console.error("License activate error:", err);
      res.status(500).json({ error: "Failed to activate offline license" });
    }
  }
);
hrWorkflowsRouter.post(
  "/settings/license/verify",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const [company] = await db.select().from(companies3).where(eq9(companies3.id, companyId)).limit(1);
      if (!company) {
        res.status(404).json({ error: "Company not found" });
        return;
      }
      const companyEmployees = await db.select({ id: employees3.id, status: employees3.status }).from(employees3).where(eq9(employees3.companyId, companyId));
      const activeEmployeeCount = companyEmployees.filter((e) => e.status === "ACTIVE").length;
      const licenseValidation = await validateCompanyLicense(company, activeEmployeeCount);
      if (company.licenseStatus !== licenseValidation.status) {
        await db.update(companies3).set({ licenseStatus: licenseValidation.status }).where(eq9(companies3.id, companyId));
      }
      res.json({ ok: true, licenseValidation });
    } catch (err) {
      console.error("License verify error:", err);
      res.status(500).json({ error: "Failed to verify license" });
    }
  }
);
hrWorkflowsRouter.post(
  "/admin/seed-demo",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const [company] = await db.select().from(companies3).where(eq9(companies3.id, companyId)).limit(1);
      await seedVivamusDemoData(companyId, authCtx.userId, company?.timezone ?? "Africa/Cairo");
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "DEMO_DATA_SEEDED",
        entityType: "company",
        entityId: companyId,
        ipAddress: req.ip
      });
      res.json({ ok: true });
    } catch (err) {
      console.error("Seed demo error:", err);
      res.status(500).json({ error: "Failed to load demo data" });
    }
  }
);
hrWorkflowsRouter.post(
  "/admin/purge-demo",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      await purgeDemoData(companyId);
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "DEMO_DATA_PURGED",
        entityType: "company",
        entityId: companyId,
        reason: "Cleared demo records prior to production operation",
        ipAddress: req.ip
      });
      res.json({ ok: true });
    } catch (err) {
      console.error("Purge demo error:", err);
      res.status(500).json({ error: "Failed to purge demo data" });
    }
  }
);
hrWorkflowsRouter.get(
  "/admin/backup",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const [company] = await db.select().from(companies3).where(eq9(companies3.id, companyId)).limit(1);
      const [settings] = await db.select().from(companySettings3).where(eq9(companySettings3.companyId, companyId)).limit(1);
      const depts = await db.select().from(departments3).where(eq9(departments3.companyId, companyId));
      const shiftRows = await db.select().from(shifts3).where(eq9(shifts3.companyId, companyId));
      const empRows = await db.select({
        id: employees3.id,
        employeeCode: employees3.employeeCode,
        fullName: employees3.fullName,
        fullNameAr: employees3.fullNameAr,
        phone: employees3.phone,
        email: employees3.email,
        departmentId: employees3.departmentId,
        employmentType: employees3.employmentType,
        hireDate: employees3.hireDate,
        status: employees3.status
      }).from(employees3).where(eq9(employees3.companyId, companyId));
      const attRows = await db.select().from(attendanceRecords3).where(eq9(attendanceRecords3.companyId, companyId));
      const leaveRows = await db.select().from(leaveRequests3).where(eq9(leaveRequests3.companyId, companyId));
      const permRows = await db.select().from(permissionRequests3).where(eq9(permissionRequests3.companyId, companyId));
      const holidayRows = await db.select().from(holidays3).where(eq9(holidays3.companyId, companyId));
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "DATABASE_BACKUP_EXPORTED",
        entityType: "company",
        entityId: companyId,
        ipAddress: req.ip
      });
      res.json({
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        schemaVersion: "1.0.0",
        company,
        settings,
        departments: depts,
        shifts: shiftRows,
        employees: empRows,
        attendanceRecords: attRows,
        leaveRequests: leaveRows,
        permissionRequests: permRows,
        holidays: holidayRows
      });
    } catch (err) {
      console.error("Backup export error:", err);
      res.status(500).json({ error: "Failed to export database backup" });
    }
  }
);
hrWorkflowsRouter.get(
  "/admin/backups",
  requireRole("SUPER_ADMIN"),
  async (_req, res) => {
    try {
      res.json({
        summary: getBackupStatusSummary(),
        backups: listBackups()
      });
    } catch (err) {
      console.error("List backups error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to list database backups" });
    }
  }
);
hrWorkflowsRouter.post(
  "/admin/backups/run",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const label = typeof req.body?.label === "string" ? req.body.label : "manual";
      const meta = await createDatabaseBackup({ label });
      await recordAudit({
        companyId: authCtx.companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "SYSTEM_BACKUP_CREATED",
        entityType: "backup",
        entityId: meta.fileName,
        newValues: { engine: meta.engine, sizeBytes: meta.sizeBytes, integrityOk: meta.integrityOk },
        ipAddress: req.ip
      });
      res.status(201).json({ backup: meta });
    } catch (err) {
      console.error("Run backup error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to create system backup" });
    }
  }
);
hrWorkflowsRouter.post(
  "/admin/backups/verify",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const fileName = String(req.body?.fileName || "").trim();
      if (!fileName) {
        res.status(400).json({ error: "Backup fileName is required" });
        return;
      }
      const verification = verifyBackupArchive(fileName);
      res.json({ verification });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "INVALID_BACKUP_NAME" || msg === "UNSUPPORTED_BACKUP_EXTENSION" || msg === "INVALID_BACKUP_PATH") {
        res.status(400).json({ error: "Invalid backup archive name" });
        return;
      }
      if (msg === "BACKUP_NOT_FOUND") {
        res.status(404).json({ error: "Backup file not found" });
        return;
      }
      console.error("Verify backup error:", msg || "failed");
      res.status(500).json({ error: "Failed to verify backup archive" });
    }
  }
);
hrWorkflowsRouter.post(
  "/admin/backups/restore",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const fileName = String(req.body?.fileName || "").trim();
      if (!fileName) {
        res.status(400).json({ error: "Backup fileName is required" });
        return;
      }
      const result = await restoreFromBackup(fileName);
      await recordAudit({
        companyId: authCtx.companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "SYSTEM_BACKUP_RESTORED",
        entityType: "backup",
        entityId: fileName,
        newValues: { safetyBackupFile: result.safetyBackupFile },
        ipAddress: req.ip
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "AUTOMATED_RESTORE_REQUIRES_SQLITE_DB_OR_HOST_PSQL") {
        res.status(400).json({ error: "In-app restore supports SQLite .db backups; use psql on the host for PostgreSQL .sql dumps." });
        return;
      }
      if (msg === "INVALID_BACKUP_NAME" || msg === "UNSUPPORTED_BACKUP_EXTENSION" || msg === "INVALID_BACKUP_PATH") {
        res.status(400).json({ error: "Invalid backup archive name" });
        return;
      }
      if (msg === "BACKUP_NOT_FOUND") {
        res.status(404).json({ error: "Backup file not found" });
        return;
      }
      if (msg === "BACKUP_VERIFICATION_FAILED") {
        res.status(422).json({ error: "Backup failed integrity or checksum verification; restore aborted." });
        return;
      }
      console.error("Restore backup error:", msg || "failed");
      res.status(500).json({ error: "Failed to restore backup archive" });
    }
  }
);
hrWorkflowsRouter.get(
  "/admin/backups/download/:fileName",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const rawName = String(req.params["fileName"] || "");
      const safePath = resolveSafeBackupPath(rawName);
      res.download(safePath, rawName);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      res.status(msg === "INVALID_BACKUP_NAME" || msg === "UNSUPPORTED_BACKUP_EXTENSION" || msg === "INVALID_BACKUP_PATH" ? 400 : 404).json({
        error: "Backup archive unavailable"
      });
    }
  }
);
hrWorkflowsRouter.post(
  "/companies/switch",
  requireRole("SUPER_ADMIN"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const targetCompanyId = Number(req.body?.companyId);
      if (!targetCompanyId || targetCompanyId !== authCtx.companyId) {
        await recordAudit({
          companyId: authCtx.companyId,
          actorUserId: authCtx.userId,
          actorName: authCtx.displayName,
          action: "COMPANY_SWITCH_DENIED",
          entityType: "company",
          entityId: Number.isFinite(targetCompanyId) ? targetCompanyId : "invalid",
          reason: "Cross-company tenant switching requires authorized user-company membership mapping",
          ipAddress: req.ip
        });
        res.status(403).json({
          error: "Forbidden: Cross-company tenant switching is not authorized for this account"
        });
        return;
      }
      const [comp] = await db.select().from(companies3).where(eq9(companies3.id, authCtx.companyId)).limit(1);
      if (!comp) {
        res.status(404).json({ error: "Company not found" });
        return;
      }
      res.json({ company: comp });
    } catch (err) {
      console.error("Switch company error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to switch company" });
    }
  }
);
var geofencePolicySchema = z2.object({
  enabled: z2.boolean(),
  enforceStrict: z2.boolean().default(false),
  centerLat: z2.number().min(-90).max(90).nullable(),
  centerLng: z2.number().min(-180).max(180).nullable(),
  radiusMeters: z2.number().int().min(20).max(5e4).default(200),
  maxAccuracyMeters: z2.number().int().min(10).max(1e4).default(250),
  allowKioskWithoutGps: z2.boolean().default(true)
});
hrWorkflowsRouter.get(
  "/settings/geofence",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const policy = await getGeofencePolicy(req.auth.companyId);
      res.json({ policy });
    } catch (err) {
      console.error("Geofence GET error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load geofence policy" });
    }
  }
);
hrWorkflowsRouter.patch(
  "/settings/geofence",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const parsed = geofencePolicySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid geofence coordinates or radius settings" });
        return;
      }
      if (parsed.data.enabled && (parsed.data.centerLat === null || parsed.data.centerLng === null)) {
        res.status(400).json({ error: "Latitude and longitude are required when geofencing is enabled" });
        return;
      }
      const saved = await saveGeofencePolicy(companyId, parsed.data);
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "GEOFENCE_POLICY_UPDATED",
        entityType: "system_config",
        entityId: `geofence_${companyId}`,
        newValues: saved,
        ipAddress: req.ip
      });
      res.json({ policy: saved });
    } catch (err) {
      console.error("Geofence PATCH error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to update geofence policy" });
    }
  }
);
var zkDeviceSchema = z2.object({
  id: z2.string().max(80).optional(),
  name: z2.string().min(2).max(100),
  ip: z2.string().min(3).max(120),
  port: z2.number().int().min(1).max(65535).default(4370),
  hasCommKey: z2.boolean().optional(),
  syncMode: z2.enum(["MANUAL_IMPORT", "LAN_AGENT"]).default("MANUAL_IMPORT"),
  enabled: z2.boolean().default(true)
});
hrWorkflowsRouter.get(
  "/integrations/zkteco/devices",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const devices = await listZKTecoDevices(req.auth.companyId);
      res.json({ devices });
    } catch (err) {
      console.error("ZKTeco list error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load ZKTeco devices" });
    }
  }
);
hrWorkflowsRouter.post(
  "/integrations/zkteco/devices",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const parsed = zkDeviceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid device configuration" });
        return;
      }
      const saved = await upsertZKTecoDevice(companyId, parsed.data);
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "ZKTECO_DEVICE_SAVED",
        entityType: "zkteco_device",
        entityId: saved.id,
        newValues: { name: saved.name, ip: saved.ip, port: saved.port, syncMode: saved.syncMode },
        ipAddress: req.ip
      });
      res.status(201).json({ device: saved });
    } catch (err) {
      console.error("ZKTeco save error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to save ZKTeco device" });
    }
  }
);
hrWorkflowsRouter.delete(
  "/integrations/zkteco/devices/:id",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const deviceId = String(req.params["id"] || "");
      const removed = await removeZKTecoDevice(companyId, deviceId);
      if (!removed) {
        res.status(404).json({ error: "Device not found" });
        return;
      }
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "ZKTECO_DEVICE_REMOVED",
        entityType: "zkteco_device",
        entityId: deviceId,
        ipAddress: req.ip
      });
      res.json({ deleted: true });
    } catch (err) {
      console.error("ZKTeco delete error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to remove ZKTeco device" });
    }
  }
);
hrWorkflowsRouter.post(
  "/integrations/zkteco/test",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const deviceId = typeof req.body?.deviceId === "string" ? req.body.deviceId : void 0;
      let ip = typeof req.body?.ip === "string" ? req.body.ip.trim() : "";
      let port2 = Number(req.body?.port) || 4370;
      if (deviceId) {
        const devices = await listZKTecoDevices(companyId);
        const target = devices.find((d) => d.id === deviceId);
        if (!target) {
          res.status(404).json({ error: "ZKTeco device not found" });
          return;
        }
        ip = target.ip;
        port2 = target.port;
      }
      if (!ip) {
        res.status(400).json({ error: "Device IP address is required" });
        return;
      }
      const testResult = await testZKTecoTcpReachability(ip, port2, 2500);
      if (deviceId) {
        await recordDeviceReachabilityResult(companyId, deviceId, testResult);
      }
      res.json({ test: testResult });
    } catch (err) {
      console.error("ZKTeco test error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to test ZKTeco TCP connection" });
    }
  }
);
var zkImportSchema = z2.object({
  deviceId: z2.string().min(1).max(80),
  logs: z2.array(
    z2.object({
      eventId: z2.string().min(1).max(80),
      employeeCode: z2.string().min(1).max(40),
      timestampIso: z2.string().datetime(),
      action: z2.enum(["CHECK_IN", "CHECK_OUT"]).optional(),
      punchState: z2.union([z2.number(), z2.string()]).optional()
    })
  ).min(1).max(1e3)
});
hrWorkflowsRouter.post(
  "/integrations/zkteco/import",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const parsed = zkImportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid ZKTeco attendance log payload" });
        return;
      }
      const summary = await importZKTecoLogs({
        companyId,
        deviceId: parsed.data.deviceId,
        actorUserId: authCtx.userId,
        logs: parsed.data.logs
      });
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "ZKTECO_LOGS_IMPORTED",
        entityType: "zkteco_device",
        entityId: parsed.data.deviceId,
        newValues: {
          importedCount: summary.importedCount,
          deduplicatedCount: summary.deduplicatedCount,
          skippedCount: summary.skippedCount,
          failedCount: summary.failedCount
        },
        ipAddress: req.ip
      });
      res.json(summary);
    } catch (err) {
      console.error("ZKTeco import error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to import ZKTeco logs" });
    }
  }
);

// src/server/routes/workforce.ts
import { Router as Router3 } from "express";
import { and as and6, desc as desc2, eq as eq10, gte as gte2, lte as lte2 } from "drizzle-orm";
import { z as z3 } from "zod";
var workforceRouter = Router3();
workforceRouter.use(requireAuth, requireCompany);
workforceRouter.get(
  "/dashboard",
  requireRole("SUPER_ADMIN", "HR_MANAGER", "SUPERVISOR"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: "Forbidden: Supervisor account has no assigned department" });
        return;
      }
      const companyId = authCtx.companyId;
      const [company] = await db.select().from(companies3).where(eq10(companies3.id, companyId)).limit(1);
      const [settings] = await db.select().from(companySettings3).where(eq10(companySettings3.companyId, companyId)).limit(1);
      const timeZone = company?.timezone ?? "Africa/Cairo";
      const todayStr = getZonedDateParts(/* @__PURE__ */ new Date(), timeZone).dateStr;
      let empRows = await db.select({
        id: employees3.id,
        employeeCode: employees3.employeeCode,
        fullName: employees3.fullName,
        fullNameAr: employees3.fullNameAr,
        departmentId: employees3.departmentId,
        positionId: employees3.positionId,
        status: employees3.status,
        avatarUrl: employees3.avatarUrl
      }).from(employees3).where(eq10(employees3.companyId, companyId));
      if (authCtx.role === "SUPERVISOR") {
        empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      }
      const activeEmployees = empRows.filter((e) => e.status === "ACTIVE" || e.status === "ON_LEAVE");
      let deptRows = await db.select().from(departments3).where(eq10(departments3.companyId, companyId));
      if (authCtx.role === "SUPERVISOR") {
        deptRows = deptRows.filter((d) => d.id === authCtx.supervisorDepartmentId);
      }
      const deptMap = new Map(deptRows.map((d) => [d.id, d]));
      const weekStartStr = addDaysToDateStr(todayStr, -6);
      const recentAtt = await db.select().from(attendanceRecords3).where(
        and6(
          eq10(attendanceRecords3.companyId, companyId),
          gte2(attendanceRecords3.workDate, weekStartStr),
          lte2(attendanceRecords3.workDate, todayStr)
        )
      );
      const todayLeaves = await db.select().from(leaveRequests3).where(
        and6(
          eq10(leaveRequests3.companyId, companyId),
          eq10(leaveRequests3.status, "APPROVED"),
          lte2(leaveRequests3.startDate, todayStr),
          gte2(leaveRequests3.endDate, todayStr)
        )
      );
      const todayHolidays = await db.select().from(holidays3).where(and6(eq10(holidays3.companyId, companyId), eq10(holidays3.holidayDate, todayStr)));
      const scopedAllEmpIds = new Set(empRows.map((e) => e.id));
      const pendingLeaves = (await db.select().from(leaveRequests3).where(and6(eq10(leaveRequests3.companyId, companyId), eq10(leaveRequests3.status, "PENDING")))).filter((l) => scopedAllEmpIds.has(l.employeeId));
      const pendingPermissions = (await db.select().from(permissionRequests3).where(and6(eq10(permissionRequests3.companyId, companyId), eq10(permissionRequests3.status, "PENDING")))).filter((p) => scopedAllEmpIds.has(p.employeeId));
      const empIdSet = new Set(activeEmployees.map((e) => e.id));
      const todayRecs = recentAtt.filter((r) => r.workDate === todayStr && empIdSet.has(r.employeeId));
      const leaveEmpIds = new Set(todayLeaves.map((l) => l.employeeId).filter((id) => empIdSet.has(id)));
      const presentIds = new Set(todayRecs.map((r) => r.employeeId));
      const lateCount = todayRecs.filter((r) => r.lateMinutes > 0 || r.status === "LATE").length;
      const currentlyWorking = todayRecs.filter((r) => r.checkInAt && !r.checkOutAt);
      const checkedOutCount = todayRecs.filter((r) => r.checkInAt && r.checkOutAt).length;
      const incompleteRecords = recentAtt.filter((r) => r.workDate < todayStr && r.checkInAt && !r.checkOutAt && empIdSet.has(r.employeeId));
      const isHolidayToday = todayHolidays.some((h) => h.holidayType !== "SPECIAL_WORKDAY");
      const dowToday = (/* @__PURE__ */ new Date(`${todayStr}T12:00:00Z`)).getUTCDay();
      const isWorkingDayToday = (settings?.workingDays ?? [0, 1, 2, 3, 4]).includes(dowToday);
      const absentCount = !isWorkingDayToday || isHolidayToday ? 0 : activeEmployees.filter((e) => !presentIds.has(e.id) && !leaveEmpIds.has(e.id)).length;
      const weeklyTrend = [];
      for (let i = -6; i <= 0; i++) {
        const d = addDaysToDateStr(todayStr, i);
        const dayRecs = recentAtt.filter((r) => r.workDate === d && empIdSet.has(r.employeeId));
        const dow = (/* @__PURE__ */ new Date(`${d}T12:00:00Z`)).getUTCDay();
        const isWorkDay = (settings?.workingDays ?? [0, 1, 2, 3, 4]).includes(dow);
        const pCount = dayRecs.length;
        const lCount = dayRecs.filter((r) => r.lateMinutes > 0 || r.status === "LATE").length;
        const aCount = isWorkDay ? Math.max(0, activeEmployees.length - pCount) : 0;
        weeklyTrend.push({ date: d, present: pCount, late: lCount, absent: aCount });
      }
      const departmentStats = deptRows.map((dept) => {
        const deptEmps = activeEmployees.filter((e) => e.departmentId === dept.id);
        const deptPresent = todayRecs.filter((r) => deptEmps.some((e) => e.id === r.employeeId)).length;
        return {
          departmentId: dept.id,
          name: dept.name,
          nameAr: dept.nameAr || dept.name,
          total: deptEmps.length,
          present: deptPresent,
          rate: deptEmps.length > 0 ? Math.round(deptPresent / deptEmps.length * 100) : 0
        };
      });
      const empMap = new Map(empRows.map((e) => [e.id, e]));
      const recentActivity = todayRecs.slice().sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).slice(0, 12).map((r) => {
        const emp = empMap.get(r.employeeId);
        const dept = emp?.departmentId ? deptMap.get(emp.departmentId) : null;
        return {
          ...r,
          employeeCode: emp?.employeeCode ?? "",
          employeeName: emp?.fullName ?? "",
          employeeNameAr: emp?.fullNameAr ?? emp?.fullName ?? "",
          departmentName: dept?.name ?? "",
          departmentNameAr: dept?.nameAr ?? dept?.name ?? ""
        };
      });
      res.json({
        companyName: company?.name ?? "Vivamus",
        companyNameAr: company?.nameAr ?? company?.name ?? "\u0641\u064A\u0641\u0627\u0645\u0648\u0633",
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
          incompleteCount: incompleteRecords.length
        },
        weeklyTrend,
        departmentStats,
        recentActivity,
        notCheckedOut: currentlyWorking.map((r) => {
          const emp = empMap.get(r.employeeId);
          return {
            id: r.id,
            employeeId: r.employeeId,
            employeeCode: emp?.employeeCode ?? "",
            employeeName: emp?.fullName ?? "",
            employeeNameAr: emp?.fullNameAr ?? emp?.fullName ?? "",
            checkInAt: r.checkInAt,
            status: r.status
          };
        }),
        pendingApprovals: {
          leaves: pendingLeaves.length,
          permissions: pendingPermissions.length
        }
      });
    } catch (err) {
      console.error("Dashboard error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load dashboard metrics" });
    }
  }
);
workforceRouter.get("/attendance/live", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const [company] = await db.select().from(companies3).where(eq10(companies3.id, companyId)).limit(1);
    const timeZone = company?.timezone ?? "Africa/Cairo";
    const workDate = req.query["date"] || getZonedDateParts(/* @__PURE__ */ new Date(), timeZone).dateStr;
    let empRows = await db.select({
      id: employees3.id,
      employeeCode: employees3.employeeCode,
      fullName: employees3.fullName,
      fullNameAr: employees3.fullNameAr,
      departmentId: employees3.departmentId,
      status: employees3.status,
      avatarUrl: employees3.avatarUrl
    }).from(employees3).where(eq10(employees3.companyId, companyId));
    if (authCtx.role === "SUPERVISOR") {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
    } else if (authCtx.role === "EMPLOYEE") {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    }
    const allowedEmpIds = new Set(empRows.map((e) => e.id));
    const deptRows = await db.select().from(departments3).where(eq10(departments3.companyId, companyId));
    const shiftRows = await db.select().from(shifts3).where(eq10(shifts3.companyId, companyId));
    const attRows = (await db.select().from(attendanceRecords3).where(and6(eq10(attendanceRecords3.companyId, companyId), eq10(attendanceRecords3.workDate, workDate)))).filter((r) => allowedEmpIds.has(r.employeeId));
    const deptMap = new Map(deptRows.map((d) => [d.id, d]));
    const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));
    const attMap = new Map(attRows.map((r) => [r.employeeId, r]));
    const rows = empRows.filter((e) => e.status !== "TERMINATED").map((e) => {
      const rec = attMap.get(e.id) ?? null;
      const dept = e.departmentId ? deptMap.get(e.departmentId) : null;
      const shift = rec?.shiftId ? shiftMap.get(rec.shiftId) : null;
      return {
        employeeId: e.id,
        employeeCode: e.employeeCode,
        fullName: e.fullName,
        fullNameAr: e.fullNameAr,
        departmentId: e.departmentId,
        departmentName: dept?.name ?? "Unassigned",
        departmentNameAr: dept?.nameAr ?? dept?.name ?? "\u063A\u064A\u0631 \u0645\u062D\u062F\u062F",
        avatarUrl: e.avatarUrl,
        recordId: rec?.id ?? null,
        workDate,
        shiftName: shift?.name ?? "Default Shift",
        shiftNameAr: shift?.nameAr ?? shift?.name ?? "\u0627\u0644\u0648\u0631\u062F\u064A\u0629 \u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A\u0629",
        checkInAt: rec?.checkInAt ?? null,
        checkOutAt: rec?.checkOutAt ?? null,
        status: rec?.status ?? (e.status === "ON_LEAVE" ? "ON_LEAVE" : "ABSENT"),
        workedMinutes: rec?.workedMinutes ?? 0,
        lateMinutes: rec?.lateMinutes ?? 0,
        earlyLeaveMinutes: rec?.earlyLeaveMinutes ?? 0,
        overtimeMinutes: rec?.overtimeMinutes ?? 0,
        isManualOverride: rec?.isManualOverride ?? false,
        syncSource: rec?.syncSource ?? null
      };
    });
    res.json({ workDate, timezone: timeZone, rows });
  } catch (err) {
    console.error("Live attendance error:", err);
    res.status(500).json({ error: "Failed to load live attendance" });
  }
});
workforceRouter.get("/attendance/history", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const [company] = await db.select().from(companies3).where(eq10(companies3.id, companyId)).limit(1);
    const timeZone = company?.timezone ?? "Africa/Cairo";
    const localToday = getZonedDateParts(/* @__PURE__ */ new Date(), timeZone).dateStr;
    const startDate = req.query["startDate"] || addDaysToDateStr(localToday, -30);
    const endDate = req.query["endDate"] || addDaysToDateStr(localToday, 1);
    const filterEmpId = req.query["employeeId"] ? Number(req.query["employeeId"]) : null;
    if (authCtx.role === "EMPLOYEE" && filterEmpId && filterEmpId !== authCtx.employeeId) {
      res.status(403).json({ error: "Forbidden: Cannot access another employee attendance history" });
      return;
    }
    let empRows = await db.select({
      id: employees3.id,
      employeeCode: employees3.employeeCode,
      fullName: employees3.fullName,
      fullNameAr: employees3.fullNameAr,
      departmentId: employees3.departmentId
    }).from(employees3).where(eq10(employees3.companyId, companyId));
    if (authCtx.role === "EMPLOYEE") {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
    } else if (authCtx.role === "SUPERVISOR") {
      if (filterEmpId) {
        const target = empRows.find((e) => e.id === filterEmpId);
        if (!target || target.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: "Forbidden: Employee is outside your assigned department" });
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
    const deptRows = await db.select().from(departments3).where(eq10(departments3.companyId, companyId));
    const deptMap = new Map(deptRows.map((d) => [d.id, d]));
    const records = await db.select().from(attendanceRecords3).where(
      and6(
        eq10(attendanceRecords3.companyId, companyId),
        gte2(attendanceRecords3.workDate, startDate),
        lte2(attendanceRecords3.workDate, endDate)
      )
    ).orderBy(desc2(attendanceRecords3.workDate));
    const filtered = records.filter((r) => allowedIds.has(r.employeeId)).map((r) => {
      const emp = empMap.get(r.employeeId);
      const dept = emp?.departmentId ? deptMap.get(emp.departmentId) : null;
      return {
        ...r,
        employeeCode: emp?.employeeCode ?? "",
        employeeName: emp?.fullName ?? "",
        employeeNameAr: emp?.fullNameAr ?? emp?.fullName ?? "",
        departmentName: dept?.name ?? "",
        departmentNameAr: dept?.nameAr ?? dept?.name ?? ""
      };
    });
    const page = Math.max(1, Number(req.query["page"]) || 1);
    const limit = Math.min(500, Math.max(1, Number(req.query["limit"]) || 500));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;
    res.json({
      records: filtered.slice(offset, offset + limit),
      pagination: { page: safePage, limit, total, totalPages }
    });
  } catch (err) {
    console.error("Attendance history error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to load attendance history" });
  }
});
workforceRouter.get(
  "/attendance/exceptions",
  requireRole("SUPER_ADMIN", "HR_MANAGER", "SUPERVISOR"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: "Forbidden: Supervisor account has no assigned department" });
        return;
      }
      const companyId = authCtx.companyId;
      const [company] = await db.select().from(companies3).where(eq10(companies3.id, companyId)).limit(1);
      const timeZone = company?.timezone ?? "Africa/Cairo";
      const todayStr = getZonedDateParts(/* @__PURE__ */ new Date(), timeZone).dateStr;
      const sinceStr = addDaysToDateStr(todayStr, -30);
      let empRows = await db.select({
        id: employees3.id,
        employeeCode: employees3.employeeCode,
        fullName: employees3.fullName,
        fullNameAr: employees3.fullNameAr,
        departmentId: employees3.departmentId
      }).from(employees3).where(eq10(employees3.companyId, companyId));
      if (authCtx.role === "SUPERVISOR") {
        empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      }
      const allowedIds = new Set(empRows.map((e) => e.id));
      const empMap = new Map(empRows.map((e) => [e.id, e]));
      const rows = await db.select().from(attendanceRecords3).where(
        and6(
          eq10(attendanceRecords3.companyId, companyId),
          gte2(attendanceRecords3.workDate, sinceStr)
        )
      ).orderBy(desc2(attendanceRecords3.workDate));
      const exceptions = rows.filter((r) => allowedIds.has(r.employeeId)).filter((r) => {
        const isOldIncomplete = r.workDate < todayStr && Boolean(r.checkInAt) && !r.checkOutAt;
        const isFlaggedOffline = Boolean(r.notes && r.notes.includes("[OFFLINE_SYNC_FLAGGED]"));
        const isFlaggedGeofence = Boolean(r.notes && r.notes.includes("[GEOFENCE_"));
        return isOldIncomplete || isFlaggedOffline || isFlaggedGeofence || r.status === "INCOMPLETE";
      }).slice(0, 100).map((r) => {
        const emp = empMap.get(r.employeeId);
        return {
          id: r.id,
          employeeId: r.employeeId,
          employeeCode: emp?.employeeCode ?? "",
          employeeName: emp?.fullName ?? "",
          employeeNameAr: emp?.fullNameAr ?? emp?.fullName ?? "",
          workDate: r.workDate,
          status: r.status,
          syncSource: r.syncSource,
          checkInAt: r.checkInAt,
          checkOutAt: r.checkOutAt,
          notes: r.notes,
          exceptionType: r.notes?.includes("[OFFLINE_SYNC_FLAGGED]") ? "OFFLINE_TIMESTAMP_MISMATCH" : r.notes?.includes("[GEOFENCE_") ? "GEOFENCE_WARNING" : "MISSING_CHECKOUT"
        };
      });
      res.json({ exceptions });
    } catch (err) {
      console.error("Attendance exceptions error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load attendance exceptions" });
    }
  }
);
workforceRouter.get("/attendance/events/:recordId", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const recordId = Number(req.params["recordId"]);
    const [rec] = await db.select({ id: attendanceRecords3.id, employeeId: attendanceRecords3.employeeId }).from(attendanceRecords3).where(and6(eq10(attendanceRecords3.id, recordId), eq10(attendanceRecords3.companyId, companyId))).limit(1);
    if (!rec) {
      res.status(404).json({ error: "Attendance record not found" });
      return;
    }
    if (authCtx.role === "EMPLOYEE" && rec.employeeId !== authCtx.employeeId) {
      res.status(403).json({ error: "Forbidden: Cannot view events for another employee" });
      return;
    }
    if (authCtx.role === "SUPERVISOR") {
      const [emp] = await db.select({ departmentId: employees3.departmentId }).from(employees3).where(and6(eq10(employees3.id, rec.employeeId), eq10(employees3.companyId, companyId))).limit(1);
      if (!emp || emp.departmentId !== authCtx.supervisorDepartmentId) {
        res.status(403).json({ error: "Forbidden: Attendance record is outside your assigned department" });
        return;
      }
    }
    const events = await db.select().from(attendanceEvents3).where(and6(eq10(attendanceEvents3.companyId, companyId), eq10(attendanceEvents3.attendanceRecordId, recordId))).orderBy(desc2(attendanceEvents3.eventTime));
    res.json({ events });
  } catch (err) {
    console.error("Attendance events error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to load attendance events" });
  }
});
workforceRouter.get("/attendance/geofence-status", async (req, res) => {
  try {
    const companyId = req.auth.companyId;
    const policy = await getGeofencePolicy(companyId);
    const configured = Boolean(policy.enabled && policy.centerLat !== null && policy.centerLng !== null);
    res.json({
      enabled: configured,
      enforceStrict: configured && policy.enforceStrict,
      radiusMeters: policy.radiusMeters
    });
  } catch (err) {
    console.error("Geofence status error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to load geofence policy" });
  }
});
workforceRouter.post("/attendance/check-in", async (req, res) => {
  try {
    const authCtx = req.auth;
    const companyId = authCtx.companyId;
    const employeeId = authCtx.employeeId;
    if (!employeeId) {
      res.status(403).json({ error: "Forbidden: Current user is not linked to an employee profile" });
      return;
    }
    const clientTxId = typeof req.body?.clientTxId === "string" ? req.body.clientTxId : void 0;
    const coords = {
      latitude: typeof req.body?.latitude === "number" ? req.body.latitude : null,
      longitude: typeof req.body?.longitude === "number" ? req.body.longitude : null,
      accuracyMeters: typeof req.body?.accuracyMeters === "number" ? req.body.accuracyMeters : null
    };
    const policy = await getGeofencePolicy(companyId);
    const geo = evaluateGeofence(policy, coords);
    if (!geo.allowed) {
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "GEOFENCE_PUNCH_BLOCKED",
        entityType: "attendance_record",
        entityId: employeeId,
        newValues: { action: "CHECK_IN", status: geo.status, distanceMeters: geo.distanceMeters },
        ipAddress: req.ip
      });
      res.status(403).json({ error: geo.errorMessage || "Outside allowed office geofence" });
      return;
    }
    const deviceInfo = geo.checked && geo.distanceMeters !== null ? `Self-Service Portal (GPS ${geo.distanceMeters}m)` : "Self-Service Portal";
    const result = await executeAttendancePunch({
      companyId,
      employeeId,
      action: "CHECK_IN",
      timestamp: /* @__PURE__ */ new Date(),
      syncSource: "ONLINE",
      clientTxId,
      actorUserId: authCtx.userId,
      deviceInfo,
      flaggedNote: geo.flagNote
    });
    res.json({ ...result, geofence: { status: geo.status, distanceMeters: geo.distanceMeters } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "DUPLICATE_CHECK_IN") {
      res.status(409).json({ error: "Already checked in today" });
      return;
    }
    if (msg === "EMPLOYEE_INACTIVE") {
      res.status(403).json({ error: "Employee profile is inactive or suspended" });
      return;
    }
    if (msg === "MONTH_CLOSED") {
      res.status(403).json({ error: "Attendance month is closed" });
      return;
    }
    console.error("Check-in error:", msg || "failed");
    res.status(500).json({ error: "Check-in failed" });
  }
});
workforceRouter.post("/attendance/check-out", async (req, res) => {
  try {
    const authCtx = req.auth;
    const companyId = authCtx.companyId;
    const employeeId = authCtx.employeeId;
    if (!employeeId) {
      res.status(403).json({ error: "Forbidden: Current user is not linked to an employee profile" });
      return;
    }
    const clientTxId = typeof req.body?.clientTxId === "string" ? req.body.clientTxId : void 0;
    const coords = {
      latitude: typeof req.body?.latitude === "number" ? req.body.latitude : null,
      longitude: typeof req.body?.longitude === "number" ? req.body.longitude : null,
      accuracyMeters: typeof req.body?.accuracyMeters === "number" ? req.body.accuracyMeters : null
    };
    const policy = await getGeofencePolicy(companyId);
    const geo = evaluateGeofence(policy, coords);
    if (!geo.allowed) {
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "GEOFENCE_PUNCH_BLOCKED",
        entityType: "attendance_record",
        entityId: employeeId,
        newValues: { action: "CHECK_OUT", status: geo.status, distanceMeters: geo.distanceMeters },
        ipAddress: req.ip
      });
      res.status(403).json({ error: geo.errorMessage || "Outside allowed office geofence" });
      return;
    }
    const deviceInfo = geo.checked && geo.distanceMeters !== null ? `Self-Service Portal (GPS ${geo.distanceMeters}m)` : "Self-Service Portal";
    const result = await executeAttendancePunch({
      companyId,
      employeeId,
      action: "CHECK_OUT",
      timestamp: /* @__PURE__ */ new Date(),
      syncSource: "ONLINE",
      clientTxId,
      actorUserId: authCtx.userId,
      deviceInfo,
      flaggedNote: geo.flagNote
    });
    res.json({ ...result, geofence: { status: geo.status, distanceMeters: geo.distanceMeters } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "NO_CHECK_IN") {
      res.status(400).json({ error: "Cannot check out before checking in" });
      return;
    }
    if (msg === "DUPLICATE_CHECK_OUT") {
      res.status(409).json({ error: "Already checked out today" });
      return;
    }
    if (msg === "INVALID_CHECKOUT_TIME") {
      res.status(400).json({ error: "Check-out time cannot be earlier than check-in time" });
      return;
    }
    if (msg === "EMPLOYEE_INACTIVE") {
      res.status(403).json({ error: "Employee profile is inactive or suspended" });
      return;
    }
    if (msg === "MONTH_CLOSED") {
      res.status(403).json({ error: "Attendance month is closed" });
      return;
    }
    console.error("Check-out error:", msg || "failed");
    res.status(500).json({ error: "Check-out failed" });
  }
});
var syncQueueSchema = z3.object({
  transactions: z3.array(
    z3.object({
      clientTxId: z3.string().min(3).max(120),
      employeeId: z3.number().int().positive().optional(),
      action: z3.enum(["CHECK_IN", "CHECK_OUT"]),
      timestampIso: z3.string().datetime(),
      latitude: z3.number().min(-90).max(90).optional(),
      longitude: z3.number().min(-180).max(180).optional(),
      accuracyMeters: z3.number().min(0).max(5e4).optional()
    })
  )
});
workforceRouter.post("/attendance/sync", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const parsed = syncQueueSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid sync payload" });
      return;
    }
    for (const tx of parsed.data.transactions) {
      if (authCtx.role === "EMPLOYEE" && tx.employeeId && tx.employeeId !== authCtx.employeeId) {
        res.status(403).json({ error: "Forbidden: Cannot sync attendance for another employee" });
        return;
      }
      const targetEmpId = authCtx.role === "EMPLOYEE" ? authCtx.employeeId : tx.employeeId ?? authCtx.employeeId;
      if (targetEmpId) {
        const [emp] = await db.select({ id: employees3.id, departmentId: employees3.departmentId }).from(employees3).where(and6(eq10(employees3.id, targetEmpId), eq10(employees3.companyId, companyId))).limit(1);
        if (!emp) {
          res.status(403).json({ error: "Forbidden: Target employee is not part of this company" });
          return;
        }
        if (authCtx.role === "SUPERVISOR" && emp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: "Forbidden: Target employee is outside your assigned department" });
          return;
        }
      }
    }
    const results = [];
    const serverNow = /* @__PURE__ */ new Date();
    const maxFutureMs = 2 * 60 * 1e3;
    const maxPastMs = 365 * 24 * 60 * 60 * 1e3;
    for (const tx of parsed.data.transactions) {
      const targetEmployeeId = authCtx.role === "EMPLOYEE" ? authCtx.employeeId : tx.employeeId ?? authCtx.employeeId;
      if (!targetEmployeeId) {
        results.push({ clientTxId: tx.clientTxId, status: "FAILED", error: "Missing employee ID" });
        continue;
      }
      const candidate = new Date(tx.timestampIso);
      if (Number.isNaN(candidate.getTime()) || candidate.getTime() - serverNow.getTime() > maxFutureMs || serverNow.getTime() - candidate.getTime() > maxPastMs) {
        results.push({ clientTxId: tx.clientTxId, status: "FAILED", error: "Timestamp is outside allowable bounds" });
        continue;
      }
      let flaggedNote;
      if (Math.abs(serverNow.getTime() - candidate.getTime()) > 15 * 60 * 1e3) {
        flaggedNote = "[OFFLINE_SYNC_FLAGGED] Timestamp differs from server time; review recommended.";
        await recordAudit({
          companyId,
          actorUserId: authCtx.userId,
          actorName: authCtx.displayName,
          action: "OFFLINE_PUNCH_FLAGGED",
          entityType: "attendance_record",
          entityId: targetEmployeeId,
          newValues: {
            employeeId: targetEmployeeId,
            action: tx.action,
            claimedTimestamp: candidate.toISOString(),
            serverTimestamp: serverNow.toISOString()
          },
          ipAddress: req.ip
        });
      }
      const geofencePolicy = await getGeofencePolicy(companyId);
      const geo = evaluateGeofence(geofencePolicy, {
        latitude: tx.latitude ?? null,
        longitude: tx.longitude ?? null,
        accuracyMeters: tx.accuracyMeters ?? null
      });
      if (!geo.allowed) {
        results.push({
          clientTxId: tx.clientTxId,
          status: "FAILED",
          error: geo.errorMessage || "Outside office geofence"
        });
        continue;
      }
      const combinedNotes = [flaggedNote, geo.flagNote].filter(Boolean).join(" | ") || void 0;
      try {
        const resPunch = await executeAttendancePunch({
          companyId,
          employeeId: targetEmployeeId,
          action: tx.action,
          timestamp: candidate,
          syncSource: "OFFLINE_SYNC",
          clientTxId: tx.clientTxId,
          actorUserId: authCtx.userId,
          deviceInfo: "Offline Sync Queue",
          flaggedNote: combinedNotes
        });
        results.push({ clientTxId: tx.clientTxId, status: resPunch.deduplicated ? "DEDUPLICATED" : "SYNCED" });
      } catch (err) {
        results.push({
          clientTxId: tx.clientTxId,
          status: "FAILED",
          error: err instanceof Error ? err.message : "Sync failed"
        });
      }
    }
    res.json({ syncedAt: (/* @__PURE__ */ new Date()).toISOString(), results });
  } catch (err) {
    console.error("Offline sync error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Offline synchronization failed" });
  }
});
var manualCorrectSchema = z3.object({
  checkInAt: z3.string().datetime().nullable().optional(),
  checkOutAt: z3.string().datetime().nullable().optional(),
  status: z3.enum(["PRESENT", "LATE", "ABSENT", "EARLY_LEAVE", "INCOMPLETE", "ON_LEAVE", "PERMISSION", "HOLIDAY", "DAY_OFF", "OVERTIME"]),
  reason: z3.string().min(3).max(300)
});
workforceRouter.patch(
  "/attendance/:id/correct",
  requireRole("SUPER_ADMIN", "HR_MANAGER", "SUPERVISOR"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: "Forbidden: Supervisor account has no assigned department" });
        return;
      }
      const companyId = authCtx.companyId;
      const recordId = Number(req.params["id"]);
      const parsed = manualCorrectSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid correction data. Reason is mandatory." });
        return;
      }
      const [existing] = await db.select().from(attendanceRecords3).where(and6(eq10(attendanceRecords3.id, recordId), eq10(attendanceRecords3.companyId, companyId))).limit(1);
      if (!existing) {
        res.status(404).json({ error: "Attendance record not found" });
        return;
      }
      if (authCtx.role === "SUPERVISOR") {
        const [targetEmp] = await db.select({ departmentId: employees3.departmentId }).from(employees3).where(and6(eq10(employees3.id, existing.employeeId), eq10(employees3.companyId, companyId))).limit(1);
        if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: "Forbidden: Cannot correct attendance outside your assigned department" });
          return;
        }
      }
      const [yStr, mStr] = existing.workDate.split("-");
      const closings = await db.select().from(monthlyClosings3).where(
        and6(
          eq10(monthlyClosings3.companyId, companyId),
          eq10(monthlyClosings3.year, Number(yStr)),
          eq10(monthlyClosings3.month, Number(mStr))
        )
      );
      const latestClosing = closings.sort((a, b) => b.version - a.version)[0];
      if (latestClosing?.status === "CLOSED") {
        res.status(403).json({ error: "Cannot modify records in a closed month. Reopen the month first." });
        return;
      }
      const [company] = await db.select().from(companies3).where(eq10(companies3.id, companyId)).limit(1);
      const timeZone = company?.timezone ?? "Africa/Cairo";
      const shift = await getActiveShiftForEmployee(companyId, existing.employeeId);
      const fallbackShift = shift ?? {
        id: 0,
        name: "Standard Shift",
        startTime: "09:00",
        endTime: "17:00",
        isOvernight: false,
        breakMinutes: 60,
        graceMinutes: 15,
        expectedHours: 7,
        overtimeEnabled: true,
        overtimeStartAfterMinutes: 30,
        applicableDays: [0, 1, 2, 3, 4]
      };
      const newCheckIn = parsed.data.checkInAt !== void 0 ? parsed.data.checkInAt ? new Date(parsed.data.checkInAt) : null : existing.checkInAt;
      const newCheckOut = parsed.data.checkOutAt !== void 0 ? parsed.data.checkOutAt ? new Date(parsed.data.checkOutAt) : null : existing.checkOutAt;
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
          timeZone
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
        workedMinutes: existing.workedMinutes
      };
      const updated = await runInDbTransaction(async () => {
        const [saved] = await db.update(attendanceRecords3).set({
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
          syncSource: "MANUAL",
          notes: parsed.data.reason,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq10(attendanceRecords3.id, existing.id)).returning();
        const nextSnapshot = {
          checkInAt: saved?.checkInAt?.toISOString() ?? null,
          checkOutAt: saved?.checkOutAt?.toISOString() ?? null,
          status: saved?.status,
          workedMinutes: saved?.workedMinutes
        };
        await db.insert(attendanceEvents3).values({
          companyId,
          attendanceRecordId: existing.id,
          employeeId: existing.employeeId,
          eventType: "MANUAL_CORRECTION",
          originalValue: oldSnapshot,
          updatedValue: nextSnapshot,
          reason: parsed.data.reason,
          actorUserId: authCtx.userId,
          deviceInfo: "Admin Correction"
        });
        return saved;
      });
      const newSnapshot = {
        checkInAt: updated?.checkInAt?.toISOString() ?? null,
        checkOutAt: updated?.checkOutAt?.toISOString() ?? null,
        status: updated?.status,
        workedMinutes: updated?.workedMinutes
      };
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "ATTENDANCE_MANUAL_CORRECTION",
        entityType: "attendance_record",
        entityId: existing.id,
        oldValues: oldSnapshot,
        newValues: newSnapshot,
        reason: parsed.data.reason,
        ipAddress: req.ip
      });
      const [linkedUser] = await db.select().from(users3).where(eq10(users3.employeeId, existing.employeeId)).limit(1);
      if (linkedUser) {
        await createNotification({
          companyId,
          targetUserId: linkedUser.id,
          title: `Attendance record updated (${existing.workDate})`,
          titleAr: `\u062A\u0639\u062F\u064A\u0644 \u0633\u062C\u0644 \u0627\u0644\u062D\u0636\u0648\u0631 (${existing.workDate})`,
          message: `${authCtx.displayName} updated your record to ${parsed.data.status}. Reason: ${parsed.data.reason}`,
          messageAr: `\u0642\u0627\u0645 ${authCtx.displayName} \u0628\u062A\u062D\u062F\u064A\u062B \u0633\u062C\u0644\u0643 \u0625\u0644\u0649 ${parsed.data.status}. \u0627\u0644\u0633\u0628\u0628: ${parsed.data.reason}`,
          category: "ATTENDANCE",
          referenceType: "attendance",
          referenceId: existing.id
        });
      }
      res.json({ record: updated });
    } catch (err) {
      console.error("Manual correction error:", err);
      res.status(500).json({ error: "Failed to update attendance record" });
    }
  }
);
var overtimeReviewSchema = z3.object({
  decision: z3.enum(["APPROVE", "REJECT"]),
  approvedMinutes: z3.number().int().min(0).max(960).optional(),
  reason: z3.string().min(3).max(300)
});
workforceRouter.patch(
  "/attendance/:id/overtime-review",
  requireRole("SUPER_ADMIN", "HR_MANAGER", "SUPERVISOR"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: "Forbidden: Supervisor account has no assigned department" });
        return;
      }
      const companyId = authCtx.companyId;
      const recordId = Number(req.params["id"]);
      const parsed = overtimeReviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Decision and review reason (min 3 chars) are required" });
        return;
      }
      const [existing] = await db.select().from(attendanceRecords3).where(and6(eq10(attendanceRecords3.id, recordId), eq10(attendanceRecords3.companyId, companyId))).limit(1);
      if (!existing) {
        res.status(404).json({ error: "Attendance record not found" });
        return;
      }
      if (authCtx.role === "SUPERVISOR") {
        const [targetEmp] = await db.select({ departmentId: employees3.departmentId }).from(employees3).where(and6(eq10(employees3.id, existing.employeeId), eq10(employees3.companyId, companyId))).limit(1);
        if (!targetEmp || targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
          res.status(403).json({ error: "Forbidden: Record belongs to another department" });
          return;
        }
      }
      const [yStr, mStr] = existing.workDate.split("-");
      const closings = await db.select().from(monthlyClosings3).where(
        and6(
          eq10(monthlyClosings3.companyId, companyId),
          eq10(monthlyClosings3.year, Number(yStr)),
          eq10(monthlyClosings3.month, Number(mStr))
        )
      );
      const latestClosing = closings.sort((a, b) => b.version - a.version)[0];
      if (latestClosing?.status === "CLOSED") {
        res.status(403).json({ error: "Cannot modify overtime in a closed month" });
        return;
      }
      const nextOvertime = parsed.data.decision === "REJECT" ? 0 : parsed.data.approvedMinutes !== void 0 ? parsed.data.approvedMinutes : existing.overtimeMinutes;
      const updated = await runInDbTransaction(async () => {
        const [saved] = await db.update(attendanceRecords3).set({
          overtimeMinutes: nextOvertime,
          notes: existing.notes ? `${existing.notes} | [OVERTIME_${parsed.data.decision}ED: ${nextOvertime}m]` : `[OVERTIME_${parsed.data.decision}ED: ${nextOvertime}m]`,
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq10(attendanceRecords3.id, existing.id)).returning();
        await db.insert(attendanceEvents3).values({
          companyId,
          attendanceRecordId: existing.id,
          employeeId: existing.employeeId,
          eventType: parsed.data.decision === "APPROVE" ? "OVERTIME_APPROVED" : "OVERTIME_REJECTED",
          originalValue: { overtimeMinutes: existing.overtimeMinutes },
          updatedValue: { overtimeMinutes: nextOvertime },
          reason: parsed.data.reason,
          actorUserId: authCtx.userId,
          deviceInfo: "Overtime Review"
        });
        return saved;
      });
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: parsed.data.decision === "APPROVE" ? "OVERTIME_APPROVED" : "OVERTIME_REJECTED",
        entityType: "attendance_record",
        entityId: existing.id,
        oldValues: { overtimeMinutes: existing.overtimeMinutes },
        newValues: { overtimeMinutes: nextOvertime },
        reason: parsed.data.reason,
        ipAddress: req.ip
      });
      res.json({ record: updated });
    } catch (err) {
      console.error("Overtime review error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to review overtime" });
    }
  }
);
workforceRouter.get(
  "/employees",
  requireRole("SUPER_ADMIN", "HR_MANAGER", "SUPERVISOR"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: "Forbidden: Supervisor account has no assigned department" });
        return;
      }
      const companyId = authCtx.companyId;
      let rows = await db.select({
        id: employees3.id,
        companyId: employees3.companyId,
        employeeCode: employees3.employeeCode,
        fullName: employees3.fullName,
        fullNameAr: employees3.fullNameAr,
        phone: employees3.phone,
        email: employees3.email,
        departmentId: employees3.departmentId,
        positionId: employees3.positionId,
        employmentType: employees3.employmentType,
        hireDate: employees3.hireDate,
        status: employees3.status,
        weeklyWorkingDays: employees3.weeklyWorkingDays,
        avatarUrl: employees3.avatarUrl,
        notes: employees3.notes,
        isDemo: employees3.isDemo,
        archivedAt: employees3.archivedAt,
        createdAt: employees3.createdAt
      }).from(employees3).where(eq10(employees3.companyId, companyId)).orderBy(employees3.employeeCode);
      if (authCtx.role === "SUPERVISOR") {
        rows = rows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      }
      const deptRows = await db.select().from(departments3).where(eq10(departments3.companyId, companyId));
      const posRows = await db.select().from(positions3).where(eq10(positions3.companyId, companyId));
      const shiftRows = await db.select().from(shifts3).where(eq10(shifts3.companyId, companyId));
      const assignRows = await db.select().from(shiftAssignments3).where(eq10(shiftAssignments3.companyId, companyId));
      const deptMap = new Map(deptRows.map((d) => [d.id, d]));
      const posMap = new Map(posRows.map((p) => [p.id, p]));
      const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));
      const enriched = rows.map((e) => {
        const dept = e.departmentId ? deptMap.get(e.departmentId) : null;
        const pos = e.positionId ? posMap.get(e.positionId) : null;
        const empAssign = assignRows.filter((a) => a.employeeId === e.id).sort((a, b) => a.effectiveFrom < b.effectiveFrom ? 1 : -1)[0];
        const shift = empAssign ? shiftMap.get(empAssign.shiftId) : null;
        return {
          ...e,
          departmentName: dept?.name ?? "Unassigned",
          departmentNameAr: dept?.nameAr ?? dept?.name ?? "\u063A\u064A\u0631 \u0645\u062D\u062F\u062F",
          positionTitle: pos?.title ?? "Unassigned",
          positionTitleAr: pos?.titleAr ?? pos?.title ?? "\u063A\u064A\u0631 \u0645\u062D\u062F\u062F",
          shiftId: shift?.id ?? null,
          shiftName: shift?.name ?? "Unassigned",
          shiftNameAr: shift?.nameAr ?? shift?.name ?? "\u063A\u064A\u0631 \u0645\u062D\u062F\u062F"
        };
      });
      const q = String(req.query["search"] || "").trim().toLowerCase();
      const statusParam = String(req.query["status"] || "").trim();
      const deptParam = String(req.query["departmentId"] || "").trim();
      const filteredEmps = enriched.filter((e) => {
        const matchQ = !q || e.fullName.toLowerCase().includes(q) || (e.fullNameAr || "").toLowerCase().includes(q) || e.employeeCode.toLowerCase().includes(q) || (e.email || "").toLowerCase().includes(q);
        const matchStatus = !statusParam || statusParam === "ALL" || e.status === statusParam;
        const matchDept = !deptParam || deptParam === "ALL" || String(e.departmentId) === deptParam;
        return matchQ && matchStatus && matchDept;
      });
      const page = Math.max(1, Number(req.query["page"]) || 1);
      const limit = Math.min(500, Math.max(1, Number(req.query["limit"]) || 500));
      const total = filteredEmps.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * limit;
      res.json({
        employees: filteredEmps.slice(offset, offset + limit),
        pagination: { page: safePage, limit, total, totalPages }
      });
    } catch (err) {
      console.error("List employees error:", err);
      res.status(500).json({ error: "Failed to load employees" });
    }
  }
);
var createEmployeeSchema = z3.object({
  employeeCode: z3.string().min(2).max(40).optional(),
  fullName: z3.string().min(2).max(120),
  fullNameAr: z3.string().max(120).optional(),
  phone: z3.string().max(40).optional(),
  email: z3.string().email().optional().or(z3.literal("")),
  departmentId: z3.number().int().positive().nullable().optional(),
  positionId: z3.number().int().positive().nullable().optional(),
  shiftId: z3.number().int().positive().nullable().optional(),
  employmentType: z3.enum(["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN"]).default("FULL_TIME"),
  hireDate: z3.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z3.enum(["ACTIVE", "INACTIVE", "ON_LEAVE", "SUSPENDED", "TERMINATED"]).default("ACTIVE"),
  pin: z3.string().min(4).max(20).default("1234"),
  weeklyWorkingDays: z3.array(z3.number().int().min(0).max(6)).nullable().optional(),
  notes: z3.string().max(500).optional()
});
workforceRouter.post(
  "/employees",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const parsed = createEmployeeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid employee data", details: parsed.error.flatten() });
        return;
      }
      const d = parsed.data;
      const existingAll = await db.select({ id: employees3.id }).from(employees3).where(eq10(employees3.companyId, companyId));
      const code = (d.employeeCode?.trim() || `VIV-${1001 + existingAll.length}`).toUpperCase();
      const dup = await db.select({ id: employees3.id }).from(employees3).where(and6(eq10(employees3.companyId, companyId), eq10(employees3.employeeCode, code))).limit(1);
      if (dup[0]) {
        res.status(409).json({ error: `Employee ID ${code} already exists` });
        return;
      }
      if (d.departmentId) {
        const [dept] = await db.select({ id: departments3.id }).from(departments3).where(and6(eq10(departments3.id, d.departmentId), eq10(departments3.companyId, companyId))).limit(1);
        if (!dept) {
          res.status(400).json({ error: "Invalid department for this company" });
          return;
        }
      }
      if (d.positionId) {
        const [pos] = await db.select({ id: positions3.id }).from(positions3).where(and6(eq10(positions3.id, d.positionId), eq10(positions3.companyId, companyId))).limit(1);
        if (!pos) {
          res.status(400).json({ error: "Invalid position for this company" });
          return;
        }
      }
      if (d.shiftId) {
        const [sh] = await db.select({ id: shifts3.id }).from(shifts3).where(and6(eq10(shifts3.id, d.shiftId), eq10(shifts3.companyId, companyId))).limit(1);
        if (!sh) {
          res.status(400).json({ error: "Invalid shift for this company" });
          return;
        }
      }
      const pinHash = hashSecret(d.pin);
      const created = await runInDbTransaction(async () => {
        const [empRow] = await db.insert(employees3).values({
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
          notes: d.notes || null
        }).returning({
          id: employees3.id,
          companyId: employees3.companyId,
          employeeCode: employees3.employeeCode,
          fullName: employees3.fullName,
          fullNameAr: employees3.fullNameAr,
          status: employees3.status,
          hireDate: employees3.hireDate
        });
        if (empRow) {
          await db.insert(users3).values({
            uid: `emp:${companyId}:${code}`,
            companyId,
            email: d.email ? d.email.trim().toLowerCase() : `${code.toLowerCase()}@employee.local`,
            displayName: d.fullName,
            role: "EMPLOYEE",
            passwordHash: pinHash,
            employeeId: empRow.id,
            isActive: d.status === "ACTIVE" || d.status === "ON_LEAVE"
          });
          if (d.shiftId) {
            await db.insert(shiftAssignments3).values({
              companyId,
              employeeId: empRow.id,
              shiftId: d.shiftId,
              effectiveFrom: d.hireDate,
              assignedByUserId: authCtx.userId
            });
          }
          const year = (/* @__PURE__ */ new Date()).getFullYear();
          const lts = await db.select().from(leaveTypes3).where(eq10(leaveTypes3.companyId, companyId));
          for (const lt of lts) {
            await db.insert(leaveBalances3).values({
              companyId,
              employeeId: empRow.id,
              leaveTypeId: lt.id,
              year,
              initialDays: String(lt.defaultAnnualDays),
              accumulatedDays: "0.00",
              usedDays: "0.00"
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
          action: "EMPLOYEE_CREATED",
          entityType: "employee",
          entityId: created.id,
          newValues: { employeeCode: code, fullName: d.fullName },
          ipAddress: req.ip
        });
      }
      res.status(201).json({ employee: created });
    } catch (err) {
      console.error("Create employee error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to create employee" });
    }
  }
);
workforceRouter.patch(
  "/employees/:id",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const empId = Number(req.params["id"]);
      const [existing] = await db.select().from(employees3).where(and6(eq10(employees3.id, empId), eq10(employees3.companyId, companyId))).limit(1);
      if (!existing) {
        res.status(404).json({ error: "Employee not found" });
        return;
      }
      const b = req.body;
      if (typeof b["departmentId"] === "number") {
        const [dept] = await db.select({ id: departments3.id }).from(departments3).where(and6(eq10(departments3.id, b["departmentId"]), eq10(departments3.companyId, companyId))).limit(1);
        if (!dept) {
          res.status(400).json({ error: "Invalid department for this company" });
          return;
        }
      }
      if (typeof b["positionId"] === "number") {
        const [pos] = await db.select({ id: positions3.id }).from(positions3).where(and6(eq10(positions3.id, b["positionId"]), eq10(positions3.companyId, companyId))).limit(1);
        if (!pos) {
          res.status(400).json({ error: "Invalid position for this company" });
          return;
        }
      }
      const updatePayload = { updatedAt: /* @__PURE__ */ new Date() };
      if (typeof b["fullName"] === "string") updatePayload["fullName"] = b["fullName"];
      if (typeof b["fullNameAr"] === "string") updatePayload["fullNameAr"] = b["fullNameAr"];
      if (typeof b["phone"] === "string") updatePayload["phone"] = b["phone"];
      if (typeof b["email"] === "string") updatePayload["email"] = b["email"];
      if (b["departmentId"] !== void 0) updatePayload["departmentId"] = b["departmentId"];
      if (b["positionId"] !== void 0) updatePayload["positionId"] = b["positionId"];
      if (typeof b["employmentType"] === "string") updatePayload["employmentType"] = b["employmentType"];
      if (typeof b["status"] === "string") updatePayload["status"] = b["status"];
      if (typeof b["notes"] === "string") updatePayload["notes"] = b["notes"];
      if (Array.isArray(b["weeklyWorkingDays"])) updatePayload["weeklyWorkingDays"] = b["weeklyWorkingDays"];
      let newPinHash = null;
      if (typeof b["pin"] === "string" && b["pin"].length >= 4) {
        newPinHash = hashSecret(b["pin"]);
        updatePayload["pinHash"] = newPinHash;
      }
      if (typeof b["employeeCode"] === "string" && authCtx.role === "SUPER_ADMIN") {
        updatePayload["employeeCode"] = b["employeeCode"].trim().toUpperCase();
      }
      const nextStatus = typeof b["status"] === "string" ? b["status"] : existing.status;
      const shouldDeactivateLinkedUser = nextStatus === "TERMINATED" || nextStatus === "SUSPENDED" || nextStatus === "INACTIVE";
      const { updated, linkedUsers } = await runInDbTransaction(async () => {
        const [saved] = await db.update(employees3).set(updatePayload).where(and6(eq10(employees3.id, empId), eq10(employees3.companyId, companyId))).returning({
          id: employees3.id,
          employeeCode: employees3.employeeCode,
          fullName: employees3.fullName,
          fullNameAr: employees3.fullNameAr,
          status: employees3.status,
          departmentId: employees3.departmentId,
          positionId: employees3.positionId
        });
        const matchedUsers = await db.select({ id: users3.id, role: users3.role }).from(users3).where(and6(eq10(users3.employeeId, empId), eq10(users3.companyId, companyId)));
        if (newPinHash) {
          await db.update(users3).set({ passwordHash: newPinHash }).where(
            and6(
              eq10(users3.employeeId, empId),
              eq10(users3.companyId, companyId),
              eq10(users3.role, "EMPLOYEE")
            )
          );
        }
        if (shouldDeactivateLinkedUser) {
          await db.update(users3).set({ isActive: false }).where(and6(eq10(users3.employeeId, empId), eq10(users3.companyId, companyId)));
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
          action: "EMPLOYEE_PIN_UPDATED",
          entityType: "employee",
          entityId: empId,
          reason: "Employee PIN synchronized with user credentials and existing sessions revoked",
          ipAddress: req.ip
        });
      }
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "EMPLOYEE_UPDATED",
        entityType: "employee",
        entityId: empId,
        oldValues: { fullName: existing.fullName, status: existing.status },
        newValues: { fullName: updated?.fullName, status: updated?.status },
        ipAddress: req.ip
      });
      res.json({ employee: updated });
    } catch (err) {
      console.error("Update employee error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to update employee" });
    }
  }
);
workforceRouter.post(
  "/employees/:id/archive",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const empId = Number(req.params["id"]);
      const { updated, linkedUsers } = await runInDbTransaction(async () => {
        const [saved] = await db.update(employees3).set({ status: "TERMINATED", archivedAt: /* @__PURE__ */ new Date(), updatedAt: /* @__PURE__ */ new Date() }).where(and6(eq10(employees3.id, empId), eq10(employees3.companyId, companyId))).returning({ id: employees3.id, employeeCode: employees3.employeeCode, status: employees3.status });
        if (!saved) {
          return { updated: null, linkedUsers: [] };
        }
        const matchedUsers = await db.select({ id: users3.id }).from(users3).where(and6(eq10(users3.employeeId, empId), eq10(users3.companyId, companyId)));
        await db.update(users3).set({ isActive: false }).where(and6(eq10(users3.employeeId, empId), eq10(users3.companyId, companyId)));
        return { updated: saved, linkedUsers: matchedUsers };
      });
      if (!updated) {
        res.status(404).json({ error: "Employee not found" });
        return;
      }
      for (const u of linkedUsers) {
        await revokeUserSessions(u.id);
      }
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "EMPLOYEE_ARCHIVED",
        entityType: "employee",
        entityId: empId,
        reason: "Archived without deleting attendance history; linked user disabled and sessions revoked",
        ipAddress: req.ip
      });
      res.json({ employee: updated });
    } catch (err) {
      console.error("Archive employee error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to archive employee" });
    }
  }
);
workforceRouter.post(
  "/employees/:id/reactivate",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const empId = Number(req.params["id"]);
      const updated = await runInDbTransaction(async () => {
        const [saved] = await db.update(employees3).set({ status: "ACTIVE", archivedAt: null, updatedAt: /* @__PURE__ */ new Date() }).where(and6(eq10(employees3.id, empId), eq10(employees3.companyId, companyId))).returning({ id: employees3.id, employeeCode: employees3.employeeCode, status: employees3.status });
        if (!saved) return null;
        await db.update(users3).set({ isActive: true }).where(and6(eq10(users3.employeeId, empId), eq10(users3.companyId, companyId)));
        return saved;
      });
      if (!updated) {
        res.status(404).json({ error: "Employee not found" });
        return;
      }
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "EMPLOYEE_REACTIVATED",
        entityType: "employee",
        entityId: empId,
        reason: "Employee reactivated and linked portal account re-enabled",
        ipAddress: req.ip
      });
      res.json({ employee: updated });
    } catch (err) {
      console.error("Reactivate employee error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to reactivate employee" });
    }
  }
);
workforceRouter.post(
  "/employees/import",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const rows = Array.isArray(req.body?.employees) ? req.body.employees : [];
      if (rows.length === 0) {
        res.status(400).json({ error: "No employee rows provided" });
        return;
      }
      let imported = 0;
      let skipped = 0;
      const defaultPinHash = hashSecret("1234");
      const depts = await db.select().from(departments3).where(eq10(departments3.companyId, companyId));
      const lts = await db.select().from(leaveTypes3).where(eq10(leaveTypes3.companyId, companyId));
      const year = (/* @__PURE__ */ new Date()).getFullYear();
      for (const raw of rows) {
        const code = String(raw.employeeCode || "").trim().toUpperCase();
        const fullName = String(raw.fullName || "").trim();
        if (!code || !fullName) {
          skipped++;
          continue;
        }
        const dup = await db.select({ id: employees3.id }).from(employees3).where(and6(eq10(employees3.companyId, companyId), eq10(employees3.employeeCode, code))).limit(1);
        if (dup[0]) {
          skipped++;
          continue;
        }
        const deptMatch = depts.find(
          (d) => d.name.toLowerCase() === String(raw.department || "").toLowerCase() || d.code === String(raw.department || "").toUpperCase()
        );
        const empPinHash = raw.pin ? hashSecret(String(raw.pin)) : defaultPinHash;
        const [created] = await db.insert(employees3).values({
          companyId,
          employeeCode: code,
          fullName,
          fullNameAr: raw.fullNameAr ? String(raw.fullNameAr) : fullName,
          phone: raw.phone ? String(raw.phone) : null,
          email: raw.email ? String(raw.email) : null,
          departmentId: deptMatch?.id ?? null,
          hireDate: raw.hireDate && /^\d{4}-\d{2}-\d{2}$/.test(String(raw.hireDate)) ? String(raw.hireDate) : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
          status: "ACTIVE",
          pinHash: empPinHash
        }).returning();
        if (created) {
          await db.insert(users3).values({
            uid: `emp:${companyId}:${code}`,
            companyId,
            email: raw.email ? String(raw.email).trim().toLowerCase() : `${code.toLowerCase()}@employee.local`,
            displayName: fullName,
            role: "EMPLOYEE",
            passwordHash: empPinHash,
            employeeId: created.id,
            isActive: true
          });
          for (const lt of lts) {
            await db.insert(leaveBalances3).values({
              companyId,
              employeeId: created.id,
              leaveTypeId: lt.id,
              year,
              initialDays: String(lt.defaultAnnualDays),
              accumulatedDays: "0.00",
              usedDays: "0.00"
            });
          }
          imported++;
        }
      }
      await recordAudit({
        companyId,
        actorUserId: authCtx.userId,
        actorName: authCtx.displayName,
        action: "EMPLOYEES_BULK_IMPORTED",
        entityType: "employee",
        entityId: "batch",
        newValues: { imported, skipped },
        ipAddress: req.ip
      });
      res.json({ imported, skipped });
    } catch (err) {
      console.error("Import employees error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Employee import failed" });
    }
  }
);
workforceRouter.get(
  "/departments",
  requireRole("SUPER_ADMIN", "HR_MANAGER", "SUPERVISOR"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      if (!isSupervisorScopeValid(authCtx)) {
        res.status(403).json({ error: "Forbidden: Supervisor account has no assigned department" });
        return;
      }
      const companyId = authCtx.companyId;
      let deptRows = await db.select().from(departments3).where(eq10(departments3.companyId, companyId));
      let posRows = await db.select().from(positions3).where(eq10(positions3.companyId, companyId));
      let empRows = await db.select({ id: employees3.id, departmentId: employees3.departmentId, status: employees3.status }).from(employees3).where(eq10(employees3.companyId, companyId));
      if (authCtx.role === "SUPERVISOR") {
        deptRows = deptRows.filter((d) => d.id === authCtx.supervisorDepartmentId);
        posRows = posRows.filter((p) => p.departmentId === authCtx.supervisorDepartmentId);
        empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      }
      const enriched = deptRows.map((d) => ({
        ...d,
        employeeCount: empRows.filter((e) => e.departmentId === d.id && e.status !== "TERMINATED").length,
        positions: posRows.filter((p) => p.departmentId === d.id)
      }));
      res.json({ departments: enriched, positions: posRows });
    } catch (err) {
      console.error("Departments error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to load departments" });
    }
  }
);
workforceRouter.post(
  "/departments",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const b = req.body;
      if (!b.name || !b.code) {
        res.status(400).json({ error: "Department name and code are required" });
        return;
      }
      const [created] = await db.insert(departments3).values({
        companyId,
        name: b.name.trim(),
        nameAr: b.nameAr?.trim() || b.name.trim(),
        code: b.code.trim().toUpperCase(),
        description: b.description || null,
        customWorkingDays: b.customWorkingDays ?? null
      }).returning();
      res.status(201).json({ department: created });
    } catch (err) {
      console.error("Create department error:", err);
      res.status(500).json({ error: "Failed to create department" });
    }
  }
);
workforceRouter.delete(
  "/departments/:id",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const deptId = Number(req.params["id"]);
      await db.delete(departments3).where(and6(eq10(departments3.id, deptId), eq10(departments3.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error("Delete department error:", err);
      res.status(500).json({ error: "Failed to delete department" });
    }
  }
);
workforceRouter.post(
  "/positions",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const b = req.body;
      if (!b.title) {
        res.status(400).json({ error: "Position title is required" });
        return;
      }
      if (b.departmentId) {
        const [dept] = await db.select({ id: departments3.id }).from(departments3).where(and6(eq10(departments3.id, b.departmentId), eq10(departments3.companyId, companyId))).limit(1);
        if (!dept) {
          res.status(400).json({ error: "Invalid department for this company" });
          return;
        }
      }
      const [created] = await db.insert(positions3).values({
        companyId,
        departmentId: b.departmentId ?? null,
        title: b.title.trim(),
        titleAr: b.titleAr?.trim() || b.title.trim(),
        level: b.level || null
      }).returning();
      res.status(201).json({ position: created });
    } catch (err) {
      console.error("Create position error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to create position" });
    }
  }
);
workforceRouter.delete(
  "/positions/:id",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const posId = Number(req.params["id"]);
      await db.delete(positions3).where(and6(eq10(positions3.id, posId), eq10(positions3.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error("Delete position error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to delete position" });
    }
  }
);
workforceRouter.get("/shifts", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    let shiftRows = await db.select().from(shifts3).where(eq10(shifts3.companyId, companyId));
    let assignRows = await db.select().from(shiftAssignments3).where(eq10(shiftAssignments3.companyId, companyId));
    let empRows = await db.select({ id: employees3.id, employeeCode: employees3.employeeCode, fullName: employees3.fullName, fullNameAr: employees3.fullNameAr, departmentId: employees3.departmentId }).from(employees3).where(eq10(employees3.companyId, companyId));
    if (authCtx.role === "EMPLOYEE") {
      empRows = empRows.filter((e) => e.id === authCtx.employeeId);
      assignRows = assignRows.filter((a) => a.employeeId === authCtx.employeeId);
      const myShiftIds = new Set(assignRows.map((a) => a.shiftId));
      shiftRows = shiftRows.filter((s) => myShiftIds.has(s.id));
    } else if (authCtx.role === "SUPERVISOR") {
      empRows = empRows.filter((e) => e.departmentId === authCtx.supervisorDepartmentId);
      const deptEmpIds = new Set(empRows.map((e) => e.id));
      assignRows = assignRows.filter((a) => deptEmpIds.has(a.employeeId));
    }
    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const shiftMap = new Map(shiftRows.map((s) => [s.id, s]));
    const assignments = assignRows.map((a) => ({
      ...a,
      employeeCode: empMap.get(a.employeeId)?.employeeCode ?? "",
      employeeName: empMap.get(a.employeeId)?.fullName ?? "",
      employeeNameAr: empMap.get(a.employeeId)?.fullNameAr ?? empMap.get(a.employeeId)?.fullName ?? "",
      shiftName: shiftMap.get(a.shiftId)?.name ?? "",
      shiftNameAr: shiftMap.get(a.shiftId)?.nameAr ?? shiftMap.get(a.shiftId)?.name ?? "",
      shiftStartTime: shiftMap.get(a.shiftId)?.startTime ?? "",
      shiftEndTime: shiftMap.get(a.shiftId)?.endTime ?? ""
    }));
    res.json({ shifts: shiftRows, assignments });
  } catch (err) {
    console.error("Shifts error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to load shifts" });
  }
});
var shiftSchema = z3.object({
  name: z3.string().min(2).max(100),
  nameAr: z3.string().max(100).optional(),
  shiftType: z3.enum(["FIXED", "ROTATING", "FLEXIBLE", "CUSTOM"]).default("FIXED"),
  startTime: z3.string().regex(/^\d{2}:\d{2}$/),
  endTime: z3.string().regex(/^\d{2}:\d{2}$/),
  breakMinutes: z3.number().int().min(0).max(240).default(60),
  graceMinutes: z3.number().int().min(0).max(120).default(15),
  expectedHours: z3.number().min(1).max(16).default(8),
  overtimeEnabled: z3.boolean().default(true),
  overtimeStartAfterMinutes: z3.number().int().min(0).max(180).default(30),
  applicableDays: z3.array(z3.number().int().min(0).max(6)).default([0, 1, 2, 3, 4]),
  color: z3.string().default("#2563EB")
});
workforceRouter.post(
  "/shifts",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const parsed = shiftSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Invalid shift data" });
        return;
      }
      const d = parsed.data;
      const isOvernight = d.endTime <= d.startTime;
      const [created] = await db.insert(shifts3).values({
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
        color: d.color
      }).returning();
      res.status(201).json({ shift: created });
    } catch (err) {
      console.error("Create shift error:", err);
      res.status(500).json({ error: "Failed to create shift" });
    }
  }
);
workforceRouter.delete(
  "/shifts/:id",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const shiftId = Number(req.params["id"]);
      await db.delete(shifts3).where(and6(eq10(shifts3.id, shiftId), eq10(shifts3.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error("Delete shift error:", err);
      res.status(500).json({ error: "Failed to delete shift" });
    }
  }
);
workforceRouter.post(
  "/shift-assignments",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const authCtx = req.auth;
      const companyId = authCtx.companyId;
      const b = req.body;
      if (!b.employeeId || !b.shiftId || !b.effectiveFrom) {
        res.status(400).json({ error: "Employee, shift, and effective date are required" });
        return;
      }
      const [targetEmp] = await db.select({ id: employees3.id }).from(employees3).where(and6(eq10(employees3.id, b.employeeId), eq10(employees3.companyId, companyId))).limit(1);
      if (!targetEmp) {
        res.status(404).json({ error: "Employee not found in this company" });
        return;
      }
      const [targetShift] = await db.select({ id: shifts3.id }).from(shifts3).where(and6(eq10(shifts3.id, b.shiftId), eq10(shifts3.companyId, companyId))).limit(1);
      if (!targetShift) {
        res.status(404).json({ error: "Shift not found in this company" });
        return;
      }
      const [created] = await db.insert(shiftAssignments3).values({
        companyId,
        employeeId: b.employeeId,
        shiftId: b.shiftId,
        effectiveFrom: b.effectiveFrom,
        effectiveTo: b.effectiveTo || null,
        isTemporary: Boolean(b.isTemporary),
        assignedByUserId: authCtx.userId
      }).returning();
      const [linkedUser] = await db.select().from(users3).where(and6(eq10(users3.employeeId, b.employeeId), eq10(users3.companyId, companyId))).limit(1);
      if (linkedUser) {
        await createNotification({
          companyId,
          targetUserId: linkedUser.id,
          title: "Shift schedule updated",
          titleAr: "\u062A\u0645 \u062A\u062D\u062F\u064A\u062B \u062C\u062F\u0648\u0644 \u0627\u0644\u0648\u0631\u062F\u064A\u0629",
          message: `Your shift assignment has been updated effective ${b.effectiveFrom}.`,
          messageAr: `\u062A\u0645 \u062A\u062D\u062F\u064A\u062B \u0648\u0631\u062F\u064A\u062A\u0643 \u0627\u0639\u062A\u0628\u0627\u0631\u0627\u064B \u0645\u0646 ${b.effectiveFrom}.`,
          category: "SHIFT"
        });
      }
      res.status(201).json({ assignment: created });
    } catch (err) {
      console.error("Create assignment error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to assign shift" });
    }
  }
);
workforceRouter.delete(
  "/shift-assignments/:id",
  requireRole("SUPER_ADMIN", "HR_MANAGER"),
  async (req, res) => {
    try {
      const companyId = req.auth.companyId;
      const id = Number(req.params["id"]);
      await db.delete(shiftAssignments3).where(and6(eq10(shiftAssignments3.id, id), eq10(shiftAssignments3.companyId, companyId)));
      res.json({ deleted: true });
    } catch (err) {
      console.error("Delete assignment error:", err instanceof Error ? err.message : "failed");
      res.status(500).json({ error: "Failed to remove shift assignment" });
    }
  }
);
workforceRouter.get("/weekly-schedules/:employeeId", async (req, res) => {
  try {
    const authCtx = req.auth;
    if (!isEmployeeIdentityValid(authCtx) || !isSupervisorScopeValid(authCtx)) {
      res.status(403).json({ error: "Forbidden: Account identity scope is incomplete" });
      return;
    }
    const companyId = authCtx.companyId;
    const employeeId = Number(req.params["employeeId"]);
    if (authCtx.role === "EMPLOYEE" && employeeId !== authCtx.employeeId) {
      res.status(403).json({ error: "Forbidden: Cannot access another employee weekly schedule" });
      return;
    }
    const [targetEmp] = await db.select({ id: employees3.id, departmentId: employees3.departmentId }).from(employees3).where(and6(eq10(employees3.id, employeeId), eq10(employees3.companyId, companyId))).limit(1);
    if (!targetEmp) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }
    if (authCtx.role === "SUPERVISOR" && targetEmp.departmentId !== authCtx.supervisorDepartmentId) {
      res.status(403).json({ error: "Forbidden: Employee is outside your assigned department" });
      return;
    }
    const rows = await db.select().from(weeklySchedules3).where(and6(eq10(weeklySchedules3.companyId, companyId), eq10(weeklySchedules3.employeeId, employeeId)));
    res.json({ schedules: rows });
  } catch (err) {
    console.error("Weekly schedules error:", err instanceof Error ? err.message : "failed");
    res.status(500).json({ error: "Failed to load weekly schedule" });
  }
});

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path6.dirname(__filename);
function resolveAppAsset(...segments) {
  const candidates = [
    path6.resolve(__dirname, ...segments),
    path6.resolve(__dirname, "..", ...segments),
    path6.resolve(process.cwd(), ...segments)
  ];
  for (const candidate of candidates) {
    if (fs5.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}
function buildAllowedLanOrigins() {
  const origins = /* @__PURE__ */ new Set();
  const raw = process.env["ALLOWED_LAN_ORIGINS"] || "";
  for (const entry of raw.split(",")) {
    const trimmed = entry.trim().replace(/\/+$/, "");
    if (trimmed) origins.add(trimmed);
  }
  const publicUrl = (process.env["LAN_PUBLIC_URL"] || "").trim().replace(/\/+$/, "");
  if (publicUrl) origins.add(publicUrl);
  return origins;
}
function isSameServerOrigin(origin, requestHost, requestProtocol) {
  if (!origin || !requestHost) return false;
  const trimmedHost = requestHost.trim();
  if (!trimmedHost || /[/@\\?\s#]/.test(trimmedHost)) {
    return false;
  }
  try {
    const originUrl = new URL(origin.trim());
    if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
      return false;
    }
    const scheme = requestProtocol?.toLowerCase() === "https" ? "https" : "http";
    const hostUrl = new URL(`${scheme}://${trimmedHost}`);
    if (hostUrl.username || hostUrl.password || hostUrl.pathname !== "/" || hostUrl.search || hostUrl.hash) {
      return false;
    }
    return originUrl.origin === hostUrl.origin;
  } catch {
    return false;
  }
}
function isOriginAllowedForLanCors(origin, isProd, isEmbeddedDesktop = process.env["VIVAMUS_EMBEDDED_DESKTOP"] === "true", requestContext) {
  if (!origin) return true;
  const cleanOrigin = origin.trim().replace(/\/+$/, "");
  const allowlist = buildAllowedLanOrigins();
  if (allowlist.has(cleanOrigin)) return true;
  if (requestContext && isSameServerOrigin(cleanOrigin, requestContext.host, requestContext.protocol)) {
    return true;
  }
  try {
    const u = new URL(cleanOrigin);
    const isLoopback = (u.protocol === "http:" || u.protocol === "https:") && (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]" || u.hostname === "::1");
    if ((!isProd || isEmbeddedDesktop) && isLoopback) {
      return true;
    }
    if (u.protocol === "app:") return true;
  } catch {
    return false;
  }
  return false;
}
async function createApp(options) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  const isProd = process.env["NODE_ENV"] === "production";
  const isEmbeddedDesktop = options?.embeddedDesktop === true || process.env["VIVAMUS_EMBEDDED_DESKTOP"] === "true";
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader("Vary", "Origin");
      if (isOriginAllowedForLanCors(origin, isProd, isEmbeddedDesktop, {
        host: req.headers.host,
        protocol: req.protocol
      })) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
        res.setHeader(
          "Access-Control-Allow-Headers",
          "Content-Type, Authorization, X-Requested-With"
        );
      } else if (req.path.startsWith("/api")) {
        if (req.method === "OPTIONS") {
          res.status(403).end();
          return;
        }
        res.status(403).json({ error: "CORS origin not permitted by server LAN policy" });
        return;
      }
    }
    if (req.method === "OPTIONS" && req.path.startsWith("/api")) {
      res.status(204).end();
      return;
    }
    next();
  });
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    res.setHeader("Permissions-Policy", "geolocation=(self), microphone=(), camera=()");
    next();
  });
  app.use(express.json({ limit: "5mb" }));
  app.get(
    "/api/downloads/source-zip",
    requireAuth,
    requireRole("SUPER_ADMIN"),
    (_req, res) => {
      if (isProd && process.env["ENABLE_SOURCE_DOWNLOAD"] !== "true") {
        res.status(403).json({ error: "Source package download is disabled in production" });
        return;
      }
      const zipPath = resolveAppAsset("public", "downloads", "vivamus-attendance-source.zip");
      if (!fs5.existsSync(zipPath)) {
        res.status(404).json({ error: "Source package not generated yet" });
        return;
      }
      res.download(zipPath, "vivamus-attendance-source.zip");
    }
  );
  app.use("/api", authAndSetupRouter);
  app.use("/api", workforceRouter);
  app.use("/api", hrWorkflowsRouter);
  if (isProd) {
    const distDir = process.env["VIVAMUS_DIST_DIR"] || resolveAppAsset("dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path6.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  app.use((err, req, res, _next) => {
    const isJsonSyntaxErr = err instanceof SyntaxError && "status" in err && err.status === 400;
    const status = isJsonSyntaxErr ? 400 : 500;
    const message = isJsonSyntaxErr ? "Malformed JSON payload" : "Internal server error";
    logger.error("Unhandled server error", {
      path: req.path,
      method: req.method,
      error: err instanceof Error ? err.message : "error"
    });
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });
  return app;
}
var port = Number(process.env["PORT"] || 3e3);
var bindHost = process.env["BIND_HOST"] || "0.0.0.0";
if (process.env["VITEST"] !== "true" && process.env["VIVAMUS_EMBEDDED_DESKTOP"] !== "true") {
  createApp().then((app) => {
    const certPath = process.env["HTTPS_CERT_PATH"]?.trim();
    const keyPath = process.env["HTTPS_KEY_PATH"]?.trim();
    const caPath = process.env["HTTPS_CA_PATH"]?.trim();
    const useHttps = Boolean(
      certPath && keyPath && fs5.existsSync(certPath) && fs5.existsSync(keyPath)
    );
    const server = useHttps ? https.createServer(
      {
        cert: fs5.readFileSync(certPath),
        key: fs5.readFileSync(keyPath),
        ...caPath && fs5.existsSync(caPath) ? { ca: fs5.readFileSync(caPath) } : {}
      },
      app
    ) : http.createServer(app);
    server.listen(port, bindHost, () => {
      const protocol = useHttps ? "https" : "http";
      logger.info("Vivamus Attendance central server started", {
        protocol,
        bindHost,
        port,
        lanPublicUrl: process.env["LAN_PUBLIC_URL"] || null
      });
      console.log(`Vivamus Attendance server listening on ${protocol}://${bindHost}:${port}`);
      startBackupScheduler();
    });
    let shuttingDown = false;
    const shutdown = (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info("Received shutdown signal, closing Vivamus server cleanly", { signal });
      stopBackupScheduler();
      server.close(async () => {
        await closeDatabaseConnections();
        process.exit(0);
      });
      setTimeout(async () => {
        await closeDatabaseConnections();
        process.exit(1);
      }, 1e4).unref();
    };
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  });
}
export {
  buildAllowedLanOrigins,
  createApp,
  isOriginAllowedForLanCors,
  isSameServerOrigin
};
