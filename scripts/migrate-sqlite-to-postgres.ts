import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

export interface TableMigrationSpec {
  name: string;
  booleanColumns: string[];
  timestampColumns: string[];
  jsonColumns: string[];
  hasSerialId: boolean;
}

export const MIGRATION_TABLES: TableMigrationSpec[] = [
  { name: 'companies', booleanColumns: ['setup_completed', 'is_demo_data'], timestampColumns: ['trial_ends_at', 'created_at'], jsonColumns: [], hasSerialId: true },
  { name: 'company_settings', booleanColumns: ['require_reason_for_correction', 'kiosk_enabled'], timestampColumns: ['updated_at'], jsonColumns: ['working_days'], hasSerialId: true },
  { name: 'system_config', booleanColumns: [], timestampColumns: ['updated_at'], jsonColumns: ['value'], hasSerialId: true },
  { name: 'departments', booleanColumns: ['is_demo'], timestampColumns: ['created_at'], jsonColumns: ['custom_working_days'], hasSerialId: true },
  { name: 'positions', booleanColumns: ['is_demo'], timestampColumns: ['created_at'], jsonColumns: [], hasSerialId: true },
  { name: 'employees', booleanColumns: ['is_demo'], timestampColumns: ['archived_at', 'created_at', 'updated_at'], jsonColumns: ['weekly_working_days'], hasSerialId: true },
  { name: 'users', booleanColumns: ['is_active'], timestampColumns: ['locked_until', 'last_login_at', 'created_at'], jsonColumns: [], hasSerialId: true },
  { name: 'shifts', booleanColumns: ['is_overnight', 'overtime_enabled', 'is_demo'], timestampColumns: ['created_at'], jsonColumns: ['applicable_days'], hasSerialId: true },
  { name: 'shift_assignments', booleanColumns: ['is_temporary'], timestampColumns: ['created_at'], jsonColumns: [], hasSerialId: true },
  { name: 'weekly_schedules', booleanColumns: ['is_working_day'], timestampColumns: [], jsonColumns: [], hasSerialId: true },
  { name: 'attendance_records', booleanColumns: ['is_manual_override', 'is_demo'], timestampColumns: ['check_in_at', 'check_out_at', 'created_at', 'updated_at'], jsonColumns: [], hasSerialId: true },
  { name: 'attendance_events', booleanColumns: [], timestampColumns: ['event_time', 'created_at'], jsonColumns: ['original_value', 'updated_value'], hasSerialId: true },
  { name: 'leave_types', booleanColumns: ['is_paid', 'requires_attachment', 'is_active'], timestampColumns: [], jsonColumns: [], hasSerialId: true },
  { name: 'leave_balances', booleanColumns: [], timestampColumns: ['updated_at'], jsonColumns: [], hasSerialId: true },
  { name: 'leave_requests', booleanColumns: ['is_demo'], timestampColumns: ['reviewed_at', 'created_at'], jsonColumns: [], hasSerialId: true },
  { name: 'permission_requests', booleanColumns: ['is_demo'], timestampColumns: ['reviewed_at', 'created_at'], jsonColumns: [], hasSerialId: true },
  { name: 'holidays', booleanColumns: ['is_recurring', 'is_demo'], timestampColumns: ['created_at'], jsonColumns: [], hasSerialId: true },
  { name: 'monthly_closings', booleanColumns: [], timestampColumns: ['closed_at', 'reopened_at'], jsonColumns: ['snapshot_summary'], hasSerialId: true },
  { name: 'notifications', booleanColumns: ['is_read'], timestampColumns: ['created_at'], jsonColumns: [], hasSerialId: true },
  { name: 'audit_logs', booleanColumns: [], timestampColumns: ['created_at'], jsonColumns: ['old_values', 'new_values'], hasSerialId: true },
];

export function normalizeSqliteRowForPg(
  row: Record<string, unknown>,
  spec: TableMigrationSpec,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const boolSet = new Set(spec.booleanColumns);
  const tsSet = new Set(spec.timestampColumns);
  const jsonSet = new Set(spec.jsonColumns);

  for (const [col, val] of Object.entries(row)) {
    if (val === null || val === undefined) {
      out[col] = null;
      continue;
    }
    if (boolSet.has(col)) {
      out[col] = val === 1 || val === true || val === 'true';
      continue;
    }
    if (tsSet.has(col)) {
      if (typeof val === 'number') {
        out[col] = new Date(val).toISOString();
      } else if (typeof val === 'string' && /^\d+$/.test(val)) {
        out[col] = new Date(Number(val)).toISOString();
      } else {
        out[col] = new Date(String(val)).toISOString();
      }
      continue;
    }
    if (jsonSet.has(col)) {
      if (typeof val === 'string') {
        try {
          out[col] = JSON.stringify(JSON.parse(val));
        } catch {
          out[col] = val;
        }
      } else {
        out[col] = JSON.stringify(val);
      }
      continue;
    }
    out[col] = val;
  }
  return out;
}

export function inspectSqliteSnapshot(sqlitePath: string): {
  sqlitePath: string;
  integrityOk: boolean;
  counts: Record<string, number>;
  totalRows: number;
} {
  const resolved = path.resolve(sqlitePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`SQLite database not found at ${resolved}`);
  }
  const db = new DatabaseSync(resolved, { readOnly: true });
  try {
    const integrity = db.prepare('PRAGMA integrity_check;').get() as { integrity_check?: string } | undefined;
    const integrityOk = integrity?.integrity_check === 'ok';
    const existing = new Set(
      (
        db
          .prepare("SELECT name FROM sqlite_master WHERE type='table'")
          .all() as Array<{ name: string }>
      ).map((r) => r.name),
    );
    const counts: Record<string, number> = {};
    let totalRows = 0;
    for (const spec of MIGRATION_TABLES) {
      if (!existing.has(spec.name)) {
        counts[spec.name] = 0;
        continue;
      }
      const row = db.prepare(`SELECT COUNT(*) AS cnt FROM "${spec.name}"`).get() as { cnt: number };
      const cnt = Number(row.cnt ?? 0);
      counts[spec.name] = cnt;
      totalRows += cnt;
    }
    return { sqlitePath: resolved, integrityOk, counts, totalRows };
  } finally {
    db.close();
  }
}

export async function runSqliteToPostgresMigration(options: {
  sqlitePath: string;
  dryRun?: boolean;
  snapshotDir?: string;
}): Promise<{
  mode: 'DRY_RUN' | 'MIGRATED';
  sqlitePath: string;
  snapshotPath?: string;
  tableCounts: Record<string, number>;
  totalRows: number;
}> {
  const inspection = inspectSqliteSnapshot(options.sqlitePath);
  if (!inspection.integrityOk) {
    throw new Error('Source SQLite failed PRAGMA integrity_check. Aborting migration.');
  }

  if (options.dryRun) {
    return {
      mode: 'DRY_RUN',
      sqlitePath: inspection.sqlitePath,
      tableCounts: inspection.counts,
      totalRows: inspection.totalRows,
    };
  }

  if (!process.env['SQL_HOST'] || !process.env['SQL_USER'] || !process.env['SQL_DB_NAME']) {
    throw new Error('SQL_HOST, SQL_USER, SQL_PASSWORD, and SQL_DB_NAME environment variables are required for live PostgreSQL migration.');
  }

  // Step 1: Create pre-migration WAL-safe SQLite snapshot before touching anything
  const snapDir = path.resolve(options.snapshotDir || path.join(process.cwd(), 'backups', 'pre-pg-migration'));
  fs.mkdirSync(snapDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const snapshotPath = path.join(snapDir, `pre-pg-migration-${stamp}.db`);

  const sqlite = new DatabaseSync(inspection.sqlitePath);
  sqlite.exec('PRAGMA busy_timeout = 5000;');
  sqlite.exec(`VACUUM INTO '${snapshotPath.replace(/'/g, "''")}';`);

  const pool = new Pool({
    host: process.env['SQL_HOST'],
    port: Number(process.env['SQL_PORT'] || 5432),
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    connectionTimeoutMillis: 15000,
  });

  const pgClient = await pool.connect();
  try {
    await pgClient.query('BEGIN');

    // Safety guard: abort if target PostgreSQL already contains non-empty operational tables
    for (const spec of MIGRATION_TABLES) {
      const existingPg = await pgClient.query(`SELECT COUNT(*)::int AS cnt FROM "${spec.name}"`);
      const pgCount = Number(existingPg.rows[0]?.cnt ?? 0);
      if (pgCount > 0) {
        throw new Error(
          `Target PostgreSQL table "${spec.name}" already has ${pgCount} row(s). Clear into an empty schema first to prevent partial merge or overwrite.`,
        );
      }
    }

    const existingTables = new Set(
      (sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>).map(
        (r) => r.name,
      ),
    );

    const migratedCounts: Record<string, number> = {};
    for (const spec of MIGRATION_TABLES) {
      if (!existingTables.has(spec.name)) {
        migratedCounts[spec.name] = 0;
        continue;
      }

      const rows = sqlite.prepare(`SELECT * FROM "${spec.name}" ORDER BY id ASC`).all() as Array<Record<string, unknown>>;
      for (const raw of rows) {
        const normalized = normalizeSqliteRowForPg(raw, spec);
        const cols = Object.keys(normalized);
        const colSql = cols.map((c) => `"${c}"`).join(', ');
        const paramSql = cols.map((_, idx) => `$${idx + 1}`).join(', ');
        const values = cols.map((c) => normalized[c]);
        await pgClient.query(`INSERT INTO "${spec.name}" (${colSql}) VALUES (${paramSql})`, values);
      }

      if (spec.hasSerialId) {
        await pgClient.query(
          `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM "${spec.name}"), 1), (SELECT COUNT(*) > 0 FROM "${spec.name}"))`,
          [spec.name],
        );
      }

      const verifyRes = await pgClient.query(`SELECT COUNT(*)::int AS cnt FROM "${spec.name}"`);
      const pgCnt = Number(verifyRes.rows[0]?.cnt ?? 0);
      if (pgCnt !== rows.length) {
        throw new Error(`Row-count parity check failed on ${spec.name}: sqlite=${rows.length}, pg=${pgCnt}`);
      }
      migratedCounts[spec.name] = pgCnt;
    }

    await pgClient.query('COMMIT');
    return {
      mode: 'MIGRATED',
      sqlitePath: inspection.sqlitePath,
      snapshotPath,
      tableCounts: migratedCounts,
      totalRows: inspection.totalRows,
    };
  } catch (err) {
    try {
      await pgClient.query('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  } finally {
    pgClient.release();
    await pool.end();
    sqlite.close();
  }
}

async function cliMain() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const pathFlagIdx = args.indexOf('--sqlite-path');
  const sqlitePath =
    (pathFlagIdx >= 0 && args[pathFlagIdx + 1]) ||
    process.env['SQLITE_DB_PATH'] ||
    path.resolve(process.cwd(), 'data', 'vivamus-attendance.db');

  const result = await runSqliteToPostgresMigration({ sqlitePath, dryRun });
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  cliMain().catch((err) => {
    console.error('Migration failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
