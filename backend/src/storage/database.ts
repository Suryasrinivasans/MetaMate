import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { environment } from '../config/environment.js';
import { logger } from '../utils/logger.js';
import * as schema from './schema.js';

/** One shared connection pool for the whole backend process. */
export const pool = new pg.Pool({
  connectionString: environment.databaseUrl,
  max: 10,
  // Without this, acquiring a connection waits forever when the DB is unreachable.
  connectionTimeoutMillis: 5_000,
});

// An idle client erroring (e.g. DB restarted) must not crash the process.
pool.on('error', (error) => {
  logger.error('PostgreSQL pool error', { error: error.message });
});

/** Typed Drizzle client. Import this in storage/*Store.ts files, not in routes. */
export const db = drizzle(pool, { schema });

export type Database = typeof db;

/**
 * Read-only connectivity check (`select 1`) bounded by `timeoutMs`.
 * Never writes data. The error detail is logged server-side only.
 */
export async function isDatabaseReachable(timeoutMs = 3_000): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs}ms`)), timeoutMs);
  });

  try {
    await Promise.race([db.execute(sql`select 1`), timeout]);
    return true;
  } catch (error) {
    logger.warn('Database connectivity check failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let poolClosed = false;

/** Releases all pooled connections. Safe to call more than once. */
export async function closeDatabase(): Promise<void> {
  if (poolClosed) return;
  poolClosed = true;
  await pool.end();
}
