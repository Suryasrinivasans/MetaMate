import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

// Used by drizzle-kit (db:generate, db:studio). `generate` does not need a database connection.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/storage/schema.ts',
  out: './migrations',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
  strict: true,
  verbose: true,
});
