/**
 * MetaMate database schema (PostgreSQL, Drizzle ORM).
 *
 * This file is the single source of truth for tables. After editing it:
 *   npm run db:generate   -> writes a new SQL migration in backend/migrations
 *   npm run db:migrate    -> applies pending migrations to DATABASE_URL
 * Commit the generated migration files. Never edit an applied migration.
 *
 * Enum values come from @metamate/shared so the DB, backend and frontend agree.
 * Keep this file free of relative imports (drizzle-kit loads it directly).
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  AVAILABILITY_STATUSES,
  CONVERSATION_SPEAKERS,
  DEMO_SESSION_TYPES,
  ESCALATION_CATEGORIES,
  ESCALATION_STATUSES,
  KNOWLEDGE_KINDS,
  KNOWLEDGE_SOURCES,
  PRODUCT_LEARNING_STATUSES,
  SESSION_STATUSES,
  TEAM_MEMBER_ROLES,
} from '@metamate/shared';

// ---------- Enums ----------

export const productLearningStatusEnum = pgEnum('product_learning_status', PRODUCT_LEARNING_STATUSES);
export const knowledgeKindEnum = pgEnum('knowledge_kind', KNOWLEDGE_KINDS);
export const knowledgeSourceEnum = pgEnum('knowledge_source', KNOWLEDGE_SOURCES);
export const teamMemberRoleEnum = pgEnum('team_member_role', TEAM_MEMBER_ROLES);
export const availabilityStatusEnum = pgEnum('availability_status', AVAILABILITY_STATUSES);
export const demoSessionTypeEnum = pgEnum('demo_session_type', DEMO_SESSION_TYPES);
export const sessionStatusEnum = pgEnum('session_status', SESSION_STATUSES);
export const conversationSpeakerEnum = pgEnum('conversation_speaker', CONVERSATION_SPEAKERS);
export const escalationCategoryEnum = pgEnum('escalation_category', ESCALATION_CATEGORIES);
export const escalationStatusEnum = pgEnum('escalation_status', ESCALATION_STATUSES);

// ---------- Helpers ----------

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------- P0: core ----------

export const products = pgTable(
  'products',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    /** URL exactly as the admin entered it (for display). */
    url: text('url').notNull(),
    /**
     * Canonical form from utils/normalizeUrl.ts. Unique, so the same product URL maps to one
     * product and its existing knowledge is reused instead of being learned again.
     */
    normalizedUrl: text('normalized_url').notNull(),
    description: text('description').notNull().default(''),
    allowedDomains: text('allowed_domains').array().notNull().default(sql`'{}'::text[]`),
    demoInstructions: text('demo_instructions'),
    learningStatus: productLearningStatusEnum('learning_status').notNull().default('NOT_STARTED'),
    /** When knowledge was last learned successfully; null = never. Used to decide reuse vs. re-learn. */
    lastLearnedAt: timestamp('last_learned_at', { withTimezone: true }),
    /** Test account for the product being demoed. Backend-only; never return to the frontend. */
    testUsername: text('test_username'),
    /** Must be encrypted by the backend before insert. Never store or log plaintext. */
    testPasswordEncrypted: text('test_password_encrypted'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex('products_normalized_url_unique').on(table.normalizedUrl)],
);

export const productKnowledge = pgTable(
  'product_knowledge',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    kind: knowledgeKindEnum('kind').notNull(),
    source: knowledgeSourceEnum('source').notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    pageUrl: text('page_url'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (table) => [index('product_knowledge_product_id_idx').on(table.productId)],
);

export const prospects = pgTable(
  'prospects',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    company: text('company'),
    jobTitle: text('job_title'),
    createdAt: createdAt(),
  },
  (table) => [index('prospects_email_idx').on(table.email)],
);

export const teamMembers = pgTable(
  'team_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    role: teamMemberRoleEnum('role').notNull(),
    availabilityStatus: availabilityStatusEnum('availability_status').notNull().default('AVAILABLE'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex('team_members_email_unique').on(table.email)],
);

export const demoSessions = pgTable(
  'demo_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    prospectId: uuid('prospect_id')
      .notNull()
      .references(() => prospects.id, { onDelete: 'restrict' }),
    type: demoSessionTypeEnum('type').notNull().default('INSTANT'),
    roomName: text('room_name').notNull(),
    status: sessionStatusEnum('status').notNull().default('CREATED'),
    assignedTeamMemberId: uuid('assigned_team_member_id').references(() => teamMembers.id, {
      onDelete: 'set null',
    }),
    /**
     * Standby Support person booked for a SCHEDULED demo (shown in the lobby and on their dashboard).
     * Separate from assignedTeamMemberId, which escalation sets to whoever takes the handoff.
     */
    supportTeamMemberId: uuid('support_team_member_id').references(() => teamMembers.id, {
      onDelete: 'set null',
    }),
    /** Calendar event id for SCHEDULED sessions (provider not chosen yet). */
    calendarEventId: text('calendar_event_id'),
    /** Short, non-sensitive reason when status = FAILED. */
    failureReason: text('failure_reason'),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('demo_sessions_room_name_unique').on(table.roomName),
    index('demo_sessions_status_idx').on(table.status),
    index('demo_sessions_product_id_idx').on(table.productId),
  ],
);

export const conversationMessages = pgTable(
  'conversation_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /**
     * Database-assigned, strictly increasing insert order. Order transcripts by this,
     * not created_at: rows inserted in one transaction share the same now() timestamp.
     */
    sequence: bigint('sequence', { mode: 'number' }).notNull().generatedAlwaysAsIdentity(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => demoSessions.id, { onDelete: 'cascade' }),
    speaker: conversationSpeakerEnum('speaker').notNull(),
    teamMemberId: uuid('team_member_id').references(() => teamMembers.id, { onDelete: 'set null' }),
    text: text('text').notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('conversation_messages_session_sequence_idx').on(table.sessionId, table.sequence)],
);

export const escalations = pgTable(
  'escalations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => demoSessions.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    reason: text('reason').notNull(),
    category: escalationCategoryEnum('category').notNull(),
    requiredRole: teamMemberRoleEnum('required_role').notNull(),
    assignedTeamMemberId: uuid('assigned_team_member_id').references(() => teamMembers.id, {
      onDelete: 'set null',
    }),
    status: escalationStatusEnum('status').notNull().default('REQUESTED'),
    createdAt: createdAt(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    index('escalations_session_id_idx').on(table.sessionId),
    index('escalations_status_idx').on(table.status),
  ],
);

// ---------- P1: trophy features ----------

export const sessionEvents = pgTable(
  'session_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => demoSessions.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (table) => [index('session_events_session_created_idx').on(table.sessionId, table.createdAt)],
);

export const demoAnalytics = pgTable('demo_analytics', {
  /** One report per session. */
  sessionId: uuid('session_id')
    .primaryKey()
    .references(() => demoSessions.id, { onDelete: 'cascade' }),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  questionsAsked: jsonb('questions_asked').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  featuresDemonstrated: jsonb('features_demonstrated').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  escalationCount: integer('escalation_count').notNull().default(0),
  unansweredQuestions: jsonb('unanswered_questions').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  productFeedback: jsonb('product_feedback').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  summary: text('summary').notNull().default(''),
  outcome: text('outcome'),
  generatedAt: timestamp('generated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Row types for services/stores, e.g. `ProductRow`, `NewProductRow`.
export type ProductRow = typeof products.$inferSelect;
export type NewProductRow = typeof products.$inferInsert;
export type ProductKnowledgeRow = typeof productKnowledge.$inferSelect;
export type NewProductKnowledgeRow = typeof productKnowledge.$inferInsert;
export type ProspectRow = typeof prospects.$inferSelect;
export type NewProspectRow = typeof prospects.$inferInsert;
export type TeamMemberRow = typeof teamMembers.$inferSelect;
export type NewTeamMemberRow = typeof teamMembers.$inferInsert;
export type DemoSessionRow = typeof demoSessions.$inferSelect;
export type NewDemoSessionRow = typeof demoSessions.$inferInsert;
export type ConversationMessageRow = typeof conversationMessages.$inferSelect;
export type NewConversationMessageRow = typeof conversationMessages.$inferInsert;
export type EscalationRow = typeof escalations.$inferSelect;
export type NewEscalationRow = typeof escalations.$inferInsert;
export type SessionEventRow = typeof sessionEvents.$inferSelect;
export type NewSessionEventRow = typeof sessionEvents.$inferInsert;
export type DemoAnalyticsRow = typeof demoAnalytics.$inferSelect;
export type NewDemoAnalyticsRow = typeof demoAnalytics.$inferInsert;
