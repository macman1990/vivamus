import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function initStandaloneSqliteDb(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    sqlite.exec('PRAGMA journal_mode = WAL;');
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
