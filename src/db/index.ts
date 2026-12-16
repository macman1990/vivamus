import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { drizzle as drizzleSqlite } from 'drizzle-orm/sqlite-proxy';
import { Pool } from 'pg';
import * as pgSchema from './schema.ts';
import * as sqliteSchema from './sqliteSchema.ts';
import { initStandaloneSqliteDb } from './sqliteInit.ts';
import { isSqliteMode } from './tables.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _sqliteInstance: ReturnType<typeof initStandaloneSqliteDb> | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

function createSqliteDatabase() {
  const dbPath =
    process.env['SQLITE_DB_PATH'] ||
    path.resolve(process.cwd(), 'data', 'vivamus-attendance.db');

  if (!global._sqliteInstance) {
    global._sqliteInstance = initStandaloneSqliteDb(dbPath);
  }
  const sqlite = global._sqliteInstance;

  return drizzleSqlite(
    async (sql, params, method) => {
      const normalized = params.map((p) => {
        if (p instanceof Date) return p.getTime();
        if (typeof p === 'boolean') return p ? 1 : 0;
        if (p === undefined) return null;
        return p;
      });
      const stmt = sqlite.prepare(sql);
      if (method === 'run') {
        stmt.run(...normalized);
        return { rows: [] };
      }
      if (method === 'get') {
        const row = stmt.get(...normalized) as Record<string, unknown> | undefined;
        if (!row) return { rows: [] };
        const cols = stmt.columns().map((c) => c.name);
        return { rows: [cols.map((name) => row[name])] };
      }
      const rows = stmt.all(...normalized) as Array<Record<string, unknown>>;
      const cols = stmt.columns().map((c) => c.name);
      return {
        rows: rows.map((row) => cols.map((name) => row[name])),
      };
    },
    { schema: sqliteSchema },
  );
}

const pool = isSqliteMode ? null : createPool();

export const db = (isSqliteMode
  ? createSqliteDatabase()
  : drizzle(pool!, { schema: pgSchema })) as ReturnType<typeof drizzle<typeof pgSchema>>;

export { pool, isSqliteMode };
