import * as pgSchema from './schema.ts';
import * as sqliteSchema from './sqliteSchema.ts';

export const isSqliteMode =
  process.env['DB_MODE'] === 'sqlite' || !process.env['SQL_HOST'];

const activeSchema = (isSqliteMode ? sqliteSchema : pgSchema) as unknown as typeof pgSchema;

export const {
  companies,
  companySettings,
  systemConfig,
  departments,
  positions,
  employees,
  users,
  shifts,
  shiftAssignments,
  weeklySchedules,
  attendanceRecords,
  attendanceEvents,
  leaveTypes,
  leaveBalances,
  leaveRequests,
  permissionRequests,
  holidays,
  monthlyClosings,
  notifications,
  auditLogs,
} = activeSchema;
