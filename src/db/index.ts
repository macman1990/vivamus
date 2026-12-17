import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { drizzle as drizzleSqlite } from 'drizzle-orm/sqlite-proxy';
import { Pool, type PoolClient } from 'pg';
import * as pgSchema from './schema.ts';
import * as sqliteSchema from './sqliteSchema.ts';
import { initStandaloneSqliteDb } from './sqliteInit.ts';
import { isSqliteMode } from './tables.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _sqliteInstance: ReturnType<typeof initStandaloneSqliteDb> | undefined;
}

const pgTxStorage = new AsyncLocalStorage<PoolClient>();

export function getSqliteFilePath(): string {
  return (
    process.env['SQLITE_DB_PATH'] ||
    path.resolve(process.cwd(), 'data', 'vivamus-attendance.db')
  );
}

export function getSqliteInstance(): ReturnType<typeof initStandaloneSqliteDb> | undefined {
  return global._sqliteInstance;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      port: process.env['SQL_PORT'] ? Number(process.env['SQL_PORT']) : 5432,
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 15,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

function createTxAwarePoolClient(realPool: Pool): Pool {
  return new Proxy(realPool, {
    get(target, prop, receiver) {
      if (prop === 'query') {
        return (...args: Parameters<Pool['query']>) => {
          const activeClient = pgTxStorage.getStore();
          if (activeClient) {
            return (activeClient.query as (...a: unknown[]) => unknown)(...args);
          }
          return (target.query as (...a: unknown[]) => unknown)(...args);
        };
      }
      return Reflect.get(target, prop, receiver);
    },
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
        if (typeof p === 'boolean') return p ? 1 : 0;
        if (p === undefined) return null;
        return p;
      });
      const activeSqlite =
        global._sqliteInstance ?? (global._sqliteInstance = initStandaloneSqliteDb(dbPath));
      const stmt = activeSqlite.prepare(sql);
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
  : drizzle(createTxAwarePoolClient(pool!), { schema: pgSchema })) as ReturnType<typeof drizzle<typeof pgSchema>>;

let sqliteTxChain: Promise<unknown> = Promise.resolve();

export async function runInDbTransaction<T>(fn: () => Promise<T>): Promise<T> {
  if (!isSqliteMode && pool) {
    const existingClient = pgTxStorage.getStore();
    if (existingClient) {
      return await fn();
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await pgTxStorage.run(client, fn);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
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
  const run = async (): Promise<T> => {
    sqlite.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn();
      sqlite.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        sqlite.exec('ROLLBACK;');
      } catch {
        // ignore rollback error if already rolled back
      }
      throw err;
    }
  };

  const next = sqliteTxChain.then(run, run);
  sqliteTxChain = next.catch(() => undefined);
  return await next;
}

export async function closeDatabaseConnections(): Promise<void> {
  if (global._postgresPool) {
    await global._postgresPool.end();
    global._postgresPool = undefined;
  }
  if (global._sqliteInstance) {
    try {
      global._sqliteInstance.close();
    } catch {
      // ignore if already closed
    }
    global._sqliteInstance = undefined;
  }
}

export { pool, isSqliteMode };
