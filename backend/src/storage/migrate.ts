/**
 * Applies pending SQL migrations from backend/migrations to DATABASE_URL.
 * Safe to run repeatedly: already-applied migrations are skipped
 * (tracked in the drizzle.__drizzle_migrations table).
 *
 * Dev:  npm run db:migrate
 * Prod: node dist/storage/migrate.js
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { logger } from '../utils/logger.js';
import { closeDatabase, db } from './database.js';

// Works from both src/storage (tsx) and dist/storage (node): both are two levels below backend/.
const migrationsFolder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');

try {
  logger.info('Running database migrations', { migrationsFolder });
  await migrate(db, { migrationsFolder });
  logger.info('Database migrations complete');
} catch (error) {
  logger.error('Database migration failed', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
