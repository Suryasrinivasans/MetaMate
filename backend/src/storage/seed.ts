/**
 * Inserts synthetic development data. Safe to run repeatedly.
 * Uses only fake people and example.com addresses: never put real staff or customer data here.
 *
 * Run: npm run db:seed
 */
import { logger } from '../utils/logger.js';
import { closeDatabase, db } from './database.js';
import { teamMembers, type NewTeamMemberRow } from './schema.js';

const seedTeamMembers: NewTeamMemberRow[] = [
  { name: 'Priya Sales', email: 'priya.sales@example.com', role: 'SALES' },
  { name: 'Arjun Analyst', email: 'arjun.analyst@example.com', role: 'BUSINESS_ANALYST' },
  { name: 'Meera Accounts', email: 'meera.accounts@example.com', role: 'ACCOUNT_MANAGER' },
  { name: 'Karthik Product', email: 'karthik.product@example.com', role: 'PRODUCT_SPECIALIST' },
  { name: 'Divya Ops', email: 'divya.ops@example.com', role: 'OPERATIONS' },
];

try {
  const inserted = await db
    .insert(teamMembers)
    .values(seedTeamMembers)
    .onConflictDoNothing({ target: teamMembers.email })
    .returning({ id: teamMembers.id });

  logger.info('Seed complete', {
    teamMembersInserted: inserted.length,
    teamMembersSkipped: seedTeamMembers.length - inserted.length,
  });
} catch (error) {
  logger.error('Seed failed', { error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
