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
});

// An idle client erroring (e.g. DB restarted) must not crash the process.
pool.on('error', (error) => {
  logger.error('PostgreSQL pool error', { error: error.message });
});

/** Typed Drizzle client. Import this in storage/*Store.ts files, not in routes. */
export const db = drizzle(pool, { schema });

export type Database = typeof db;

export async function isDatabaseReachable(): Promise<boolean> {
  try {
    await db.execute(sql`select 1`);
    return true;
  } catch (error) {
    logger.warn('Database health check failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
