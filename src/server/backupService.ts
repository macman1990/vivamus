import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { getSqliteFilePath, getSqliteInstance, isSqliteMode, pool } from '../db/index.ts';
import { initStandaloneSqliteDb } from '../db/sqliteInit.ts';
import { logger } from './logger.ts';

export interface BackupMetadata {
  fileName: string;
  engine: 'sqlite' | 'postgresql';
  format: 'sqlite_db' | 'pg_dump_sql' | 'pg_json_snapshot';
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  integrityOk: boolean;
  label?: string;
  tableCounts?: Record<string, number>;
}

export interface BackupVerificationResult {
  fileName: string;
  valid: boolean;
  sha256Matches: boolean;
  integrityOk: boolean;
  tableCounts: Record<string, number>;
  details: string;
}

const SAFE_BACKUP_EXTS = new Set(['.db', '.sql', '.json']);
const CORE_VERIFICATION_TABLES = [
  'companies',
  'company_settings',
  'departments',
  'employees',
  'users',
  'shifts',
  'attendance_records',
  'attendance_events',
  'leave_requests',
  'permission_requests',
  'audit_logs',
];

let backupTimer: NodeJS.Timeout | null = null;
let lastAutoBackupAt: string | null = null;
let lastAutoBackupError: string | null = null;

export function getBackupDirectory(customDir?: string): string {
  return path.resolve(customDir || process.env['BACKUP_DIR'] || path.join(process.cwd(), 'backups', 'auto'));
}

export function resolveSafeBackupPath(fileName: string, customDir?: string): string {
  const baseDir = getBackupDirectory(customDir);
  const cleanName = path.basename(fileName.trim());
  if (!cleanName || cleanName !== fileName.trim() || cleanName.includes('..')) {
    throw new Error('INVALID_BACKUP_NAME');
  }
  const ext = path.extname(cleanName).toLowerCase();
  if (!SAFE_BACKUP_EXTS.has(ext)) {
    throw new Error('UNSUPPORTED_BACKUP_EXTENSION');
  }
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('INVALID_BACKUP_PATH');
  }
  return resolved;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  const buf = fs.readFileSync(filePath);
  hash.update(buf);
  return hash.digest('hex');
}

function inspectSqliteArchiveCounts(dbFilePath: string): { integrityOk: boolean; counts: Record<string, number> } {
  const conn = new DatabaseSync(dbFilePath, { readOnly: true });
  try {
    const check = conn.prepare('PRAGMA integrity_check;').get() as { integrity_check?: string } | undefined;
    const integrityOk = check?.integrity_check === 'ok';
    const counts: Record<string, number> = {};
    const existingTables = new Set(
      (
        conn
          .prepare("SELECT name FROM sqlite_master WHERE type='table'")
          .all() as Array<{ name: string }>
      ).map((r) => r.name),
    );
    for (const table of CORE_VERIFICATION_TABLES) {
      if (!existingTables.has(table)) continue;
      const row = conn.prepare(`SELECT COUNT(*) AS cnt FROM "${table}"`).get() as { cnt: number };
      counts[table] = Number(row.cnt ?? 0);
    }
    return { integrityOk, counts };
  } finally {
    conn.close();
  }
}

export async function createDatabaseBackup(options?: {
  label?: string;
  backupDir?: string;
  sqliteDbPath?: string;
  retentionCount?: number;
}): Promise<BackupMetadata> {
  const backupDir = getBackupDirectory(options?.backupDir);
  fs.mkdirSync(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeLabel = options?.label
    ? `-${options.label.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`
    : '';

  if (isSqliteMode) {
    const sourcePath = options?.sqliteDbPath || getSqliteFilePath();
    const fileName = `vivamus-sqlite-${stamp}${safeLabel}.db`;
    const targetPath = path.join(backupDir, fileName);
    const escapedTarget = targetPath.replace(/'/g, "''");

    const activeSqlite = !options?.sqliteDbPath ? getSqliteInstance() : undefined;
    if (activeSqlite) {
      activeSqlite.exec(`VACUUM INTO '${escapedTarget}';`);
    } else {
      const tempConn = new DatabaseSync(sourcePath);
      try {
        tempConn.exec('PRAGMA busy_timeout = 5000;');
        tempConn.exec(`VACUUM INTO '${escapedTarget}';`);
      } finally {
        tempConn.close();
      }
    }

    const inspection = inspectSqliteArchiveCounts(targetPath);
    if (!inspection.integrityOk) {
      fs.unlinkSync(targetPath);
      throw new Error('SQLITE_BACKUP_INTEGRITY_FAILED');
    }

    const stat = fs.statSync(targetPath);
    const meta: BackupMetadata = {
      fileName,
      engine: 'sqlite',
      format: 'sqlite_db',
      createdAt: new Date().toISOString(),
      sizeBytes: stat.size,
      sha256: sha256File(targetPath),
      integrityOk: inspection.integrityOk,
      label: options?.label,
      tableCounts: inspection.counts,
    };
    fs.writeFileSync(`${targetPath}.meta.json`, JSON.stringify(meta, null, 2), 'utf8');

    const retention = options?.retentionCount ?? Math.max(3, Number(process.env['BACKUP_RETENTION_COUNT'] || 14));
    pruneOldBackups(retention, backupDir);
    logger.info('SQLite database backup created', { fileName, sizeBytes: stat.size, label: options?.label });
    return meta;
  }

  // PostgreSQL mode: prefer pg_dump, fall back cleanly to transactional verified JSON snapshot
  if (!pool) {
    throw new Error('POSTGRES_POOL_UNAVAILABLE');
  }

  try {
    const fileName = `vivamus-pg-${stamp}${safeLabel}.sql`;
    const targetPath = path.join(backupDir, fileName);
    execFileSync(
      'pg_dump',
      [
        '--no-owner',
        '--no-privileges',
        '-h',
        process.env['SQL_HOST'] || '127.0.0.1',
        '-p',
        String(process.env['SQL_PORT'] || 5432),
        '-U',
        process.env['SQL_USER'] || 'postgres',
        '-d',
        process.env['SQL_DB_NAME'] || 'vivamus_attendance',
        '-f',
        targetPath,
      ],
      {
        env: { ...process.env, PGPASSWORD: process.env['SQL_PASSWORD'] || '' },
        stdio: 'pipe',
      },
    );
    const stat = fs.statSync(targetPath);
    const counts: Record<string, number> = {};
    for (const table of CORE_VERIFICATION_TABLES) {
      const r = await pool.query(`SELECT COUNT(*)::int AS cnt FROM "${table}"`);
      counts[table] = Number(r.rows[0]?.cnt ?? 0);
    }
    const meta: BackupMetadata = {
      fileName,
      engine: 'postgresql',
      format: 'pg_dump_sql',
      createdAt: new Date().toISOString(),
      sizeBytes: stat.size,
      sha256: sha256File(targetPath),
      integrityOk: stat.size > 0,
      label: options?.label,
      tableCounts: counts,
    };
    fs.writeFileSync(`${targetPath}.meta.json`, JSON.stringify(meta, null, 2), 'utf8');
    pruneOldBackups(options?.retentionCount ?? Math.max(3, Number(process.env['BACKUP_RETENTION_COUNT'] || 14)), backupDir);
    logger.info('PostgreSQL pg_dump backup created', { fileName, sizeBytes: stat.size });
    return meta;
  } catch {
    // Portable JSON snapshot fallback when pg_dump binary is absent in container/host
    const fileName = `vivamus-pg-${stamp}${safeLabel}.json`;
    const targetPath = path.join(backupDir, fileName);
    const snapshot: Record<string, unknown[]> = {};
    const counts: Record<string, number> = {};
    const tablesRes = await pool.query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    for (const row of tablesRes.rows as Array<{ tablename: string }>) {
      const tbl = row.tablename;
      const dataRes = await pool.query(`SELECT * FROM "${tbl}"`);
      snapshot[tbl] = dataRes.rows;
      if (CORE_VERIFICATION_TABLES.includes(tbl)) {
        counts[tbl] = dataRes.rows.length;
      }
    }
    fs.writeFileSync(
      targetPath,
      JSON.stringify({ engine: 'postgresql', exportedAt: new Date().toISOString(), tables: snapshot }, null, 2),
      'utf8',
    );
    const stat = fs.statSync(targetPath);
    const meta: BackupMetadata = {
      fileName,
      engine: 'postgresql',
      format: 'pg_json_snapshot',
      createdAt: new Date().toISOString(),
      sizeBytes: stat.size,
      sha256: sha256File(targetPath),
      integrityOk: true,
      label: options?.label,
      tableCounts: counts,
    };
    fs.writeFileSync(`${targetPath}.meta.json`, JSON.stringify(meta, null, 2), 'utf8');
    pruneOldBackups(options?.retentionCount ?? Math.max(3, Number(process.env['BACKUP_RETENTION_COUNT'] || 14)), backupDir);
    logger.info('PostgreSQL JSON snapshot backup created', { fileName, sizeBytes: stat.size });
    return meta;
  }
}

export function listBackups(customDir?: string): BackupMetadata[] {
  const backupDir = getBackupDirectory(customDir);
  if (!fs.existsSync(backupDir)) return [];

  const files = fs
    .readdirSync(backupDir)
    .filter((f) => SAFE_BACKUP_EXTS.has(path.extname(f).toLowerCase()));

  const results: BackupMetadata[] = [];
  for (const fileName of files) {
    const filePath = path.join(backupDir, fileName);
    const stat = fs.statSync(filePath);
    const metaPath = `${filePath}.meta.json`;
    if (fs.existsSync(metaPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as BackupMetadata;
        results.push({ ...parsed, fileName, sizeBytes: stat.size });
        continue;
      } catch {
        // Reconstruct minimal metadata below
      }
    }
    const ext = path.extname(fileName).toLowerCase();
    results.push({
      fileName,
      engine: ext === '.db' ? 'sqlite' : 'postgresql',
      format: ext === '.db' ? 'sqlite_db' : ext === '.sql' ? 'pg_dump_sql' : 'pg_json_snapshot',
      createdAt: stat.mtime.toISOString(),
      sizeBytes: stat.size,
      sha256: sha256File(filePath),
      integrityOk: stat.size > 0,
    });
  }

  return results.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function pruneOldBackups(retentionCount: number, customDir?: string): number {
  const keep = Math.max(1, retentionCount);
  const backups = listBackups(customDir);
  if (backups.length <= keep) return 0;

  const backupDir = getBackupDirectory(customDir);
  const toDelete = backups.slice(keep);
  let removed = 0;
  for (const item of toDelete) {
    // Keep pre-restore safety snapshots longer unless far over retention
    if (item.label === 'pre-restore' && backups.length - removed <= keep + 3) {
      continue;
    }
    try {
      const target = resolveSafeBackupPath(item.fileName, customDir);
      if (fs.existsSync(target)) fs.unlinkSync(target);
      const meta = `${target}.meta.json`;
      if (fs.existsSync(meta)) fs.unlinkSync(meta);
      removed += 1;
    } catch {
      // Ignore deletion issues
    }
  }
  if (removed > 0) {
    logger.info('Pruned expired backups', { backupDir, removed, kept: backups.length - removed });
  }
  return removed;
}

export function verifyBackupArchive(
  fileName: string,
  options?: { backupDir?: string },
): BackupVerificationResult {
  const targetPath = resolveSafeBackupPath(fileName, options?.backupDir);
  if (!fs.existsSync(targetPath)) {
    throw new Error('BACKUP_NOT_FOUND');
  }

  const metaPath = `${targetPath}.meta.json`;
  let sha256Matches = true;
  if (fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as BackupMetadata;
      sha256Matches = sha256File(targetPath) === meta.sha256;
    } catch {
      sha256Matches = false;
    }
  }

  const ext = path.extname(targetPath).toLowerCase();
  if (ext === '.db') {
    // Strictly isolated restore check inside an ephemeral OS temp directory — never alters live database
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vivamus-verify-'));
    try {
      const tempCopy = path.join(tmpDir, path.basename(targetPath));
      fs.copyFileSync(targetPath, tempCopy);
      const inspection = inspectSqliteArchiveCounts(tempCopy);
      const hasCompaniesTable = typeof inspection.counts['companies'] === 'number';
      const valid = sha256Matches && inspection.integrityOk && hasCompaniesTable;
      return {
        fileName: path.basename(targetPath),
        valid,
        sha256Matches,
        integrityOk: inspection.integrityOk,
        tableCounts: inspection.counts,
        details: valid
          ? 'Isolated SQLite integrity check (PRAGMA integrity_check=ok) and SHA-256 checksum verified.'
          : 'Backup verification failed checksum or SQLite integrity checks.',
      };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  if (ext === '.json') {
    const parsed = JSON.parse(fs.readFileSync(targetPath, 'utf8')) as {
      tables?: Record<string, unknown[]>;
    };
    const counts: Record<string, number> = {};
    const valid = Boolean(parsed?.tables && typeof parsed.tables === 'object' && sha256Matches);
    if (parsed?.tables) {
      for (const tbl of CORE_VERIFICATION_TABLES) {
        if (Array.isArray(parsed.tables[tbl])) {
          counts[tbl] = parsed.tables[tbl].length;
        }
      }
    }
    return {
      fileName: path.basename(targetPath),
      valid,
      sha256Matches,
      integrityOk: valid,
      tableCounts: counts,
      details: valid ? 'JSON snapshot checksum and table structure verified.' : 'Invalid snapshot JSON or checksum.',
    };
  }

  // .sql pg_dump archive
  const contentHead = fs.readFileSync(targetPath, 'utf8').slice(0, 4096);
  const looksSql = contentHead.includes('PostgreSQL') || contentHead.includes('CREATE TABLE') || contentHead.includes('SET ');
  const valid = sha256Matches && looksSql;
  return {
    fileName: path.basename(targetPath),
    valid,
    sha256Matches,
    integrityOk: valid,
    tableCounts: {},
    details: valid ? 'PostgreSQL SQL dump header and SHA-256 checksum verified.' : 'SQL dump verification failed.',
  };
}

export async function restoreFromBackup(
  fileName: string,
  options?: { backupDir?: string; sqliteDbPath?: string },
): Promise<{ restored: boolean; safetyBackupFile: string; verification: BackupVerificationResult }> {
  const backupDir = getBackupDirectory(options?.backupDir);
  const verification = verifyBackupArchive(fileName, { backupDir });
  if (!verification.valid) {
    throw new Error('BACKUP_VERIFICATION_FAILED');
  }

  const ext = path.extname(fileName).toLowerCase();
  if (!isSqliteMode || ext !== '.db') {
    throw new Error('AUTOMATED_RESTORE_REQUIRES_SQLITE_DB_OR_HOST_PSQL');
  }

  const sourceBackupPath = resolveSafeBackupPath(fileName, backupDir);
  const liveDbPath = options?.sqliteDbPath || getSqliteFilePath();

  // Always preserve current database state cleanly before overwriting
  const safety = await createDatabaseBackup({
    label: 'pre-restore',
    backupDir,
    sqliteDbPath: liveDbPath,
  });

  const usingGlobal = !options?.sqliteDbPath && Boolean(global._sqliteInstance);
  if (usingGlobal && global._sqliteInstance) {
    try {
      global._sqliteInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // ignore checkpoint warning
    }
    global._sqliteInstance.close();
    global._sqliteInstance = undefined;
  }

  try {
    for (const sidecar of [`${liveDbPath}-wal`, `${liveDbPath}-shm`]) {
      if (fs.existsSync(sidecar)) {
        fs.unlinkSync(sidecar);
      }
    }
    fs.copyFileSync(sourceBackupPath, liveDbPath);

    const check = inspectSqliteArchiveCounts(liveDbPath);
    if (!check.integrityOk) {
      throw new Error('RESTORED_DB_INTEGRITY_FAILED');
    }

    if (usingGlobal) {
      global._sqliteInstance = initStandaloneSqliteDb(liveDbPath);
    }

    logger.warn('SQLite database restored from verified backup archive', {
      restoredFrom: fileName,
      safetyBackup: safety.fileName,
    });
    return { restored: true, safetyBackupFile: safety.fileName, verification };
  } catch (err) {
    // Roll back automatically from pre-restore snapshot
    const safetyPath = resolveSafeBackupPath(safety.fileName, backupDir);
    if (fs.existsSync(safetyPath)) {
      fs.copyFileSync(safetyPath, liveDbPath);
      if (usingGlobal) {
        global._sqliteInstance = initStandaloneSqliteDb(liveDbPath);
      }
    }
    throw err;
  }
}

export function getBackupStatusSummary(): {
  backupDir: string;
  totalBackups: number;
  latestBackup: BackupMetadata | null;
  lastAutoBackupAt: string | null;
  lastAutoBackupError: string | null;
} {
  const backups = listBackups();
  return {
    backupDir: getBackupDirectory(),
    totalBackups: backups.length,
    latestBackup: backups[0] ?? null,
    lastAutoBackupAt,
    lastAutoBackupError,
  };
}

export function startBackupScheduler(): void {
  if (process.env['VITEST'] === 'true' || backupTimer) return;

  const hours = Math.max(1, Number(process.env['BACKUP_INTERVAL_HOURS'] || 12));
  const intervalMs = hours * 60 * 60 * 1000;

  const runTick = async () => {
    try {
      const meta = await createDatabaseBackup({ label: 'scheduled' });
      lastAutoBackupAt = meta.createdAt;
      lastAutoBackupError = null;
    } catch (err) {
      lastAutoBackupError = err instanceof Error ? err.message : 'Scheduled backup error';
      logger.error('Scheduled database backup failed', { error: lastAutoBackupError });
    }
  };

  // Run initial backup shortly after boot if none created within the last interval
  const existing = listBackups();
  const latestMs = existing[0] ? new Date(existing[0].createdAt).getTime() : 0;
  if (!latestMs || Date.now() - latestMs >= intervalMs) {
    setTimeout(() => {
      void runTick();
    }, 10_000).unref();
  }

  backupTimer = setInterval(() => {
    void runTick();
  }, intervalMs);
  backupTimer.unref();
}

export function stopBackupScheduler(): void {
  if (backupTimer) {
    clearInterval(backupTimer);
    backupTimer = null;
  }
}
