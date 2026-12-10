CREATE TYPE "public"."availability_status" AS ENUM('AVAILABLE', 'BUSY', 'OFFLINE');--> statement-breakpoint
CREATE TYPE "public"."conversation_speaker" AS ENUM('PROSPECT', 'AGENT', 'HUMAN', 'SYSTEM');--> statement-breakpoint
CREATE TYPE "public"."demo_session_type" AS ENUM('INSTANT', 'SCHEDULED');--> statement-breakpoint
CREATE TYPE "public"."escalation_category" AS ENUM('PRICING', 'DISCOUNT', 'CONTRACT', 'LEGAL_COMPLIANCE', 'CUSTOM_INTEGRATION', 'UNSUPPORTED_FEATURE', 'BUSINESS_JUDGEMENT', 'UNKNOWN_ANSWER', 'HUMAN_REQUESTED');--> statement-breakpoint
CREATE TYPE "public"."escalation_status" AS ENUM('REQUESTED', 'ASSIGNED', 'ACCEPTED', 'RESOLVED', 'UNAVAILABLE');--> statement-breakpoint
CREATE TYPE "public"."knowledge_kind" AS ENUM('FEATURE', 'WORKFLOW', 'PAGE', 'FAQ', 'NOTE');--> statement-breakpoint
CREATE TYPE "public"."knowledge_source" AS ENUM('MANUAL', 'LEARNED');--> statement-breakpoint
CREATE TYPE "public"."product_learning_status" AS ENUM('NOT_STARTED', 'LEARNING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('CREATED', 'INITIALIZING', 'READY', 'IN_PROGRESS', 'ESCALATING', 'COMPLETED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."team_member_role" AS ENUM('SALES', 'BUSINESS_ANALYST', 'ACCOUNT_MANAGER', 'PRODUCT_SPECIALIST', 'OPERATIONS');--> statement-breakpoint
CREATE TABLE "conversation_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence" bigint GENERATED ALWAYS AS IDENTITY (sequence name "conversation_messages_sequence_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"session_id" uuid NOT NULL,
	"speaker" "conversation_speaker" NOT NULL,
	"team_member_id" uuid,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "demo_analytics" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"duration_seconds" integer DEFAULT 0 NOT NULL,
	"questions_asked" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"features_demonstrated" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"escalation_count" integer DEFAULT 0 NOT NULL,
	"unanswered_questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"product_feedback" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"outcome" text,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "demo_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"prospect_id" uuid NOT NULL,
	"type" "demo_session_type" DEFAULT 'INSTANT' NOT NULL,
	"room_name" text NOT NULL,
	"status" "session_status" DEFAULT 'CREATED' NOT NULL,
	"assigned_team_member_id" uuid,
	"calendar_event_id" text,
	"failure_reason" text,
	"scheduled_for" timestamp with time zone,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "escalations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"question" text NOT NULL,
	"reason" text NOT NULL,
	"category" "escalation_category" NOT NULL,
	"required_role" "team_member_role" NOT NULL,
	"assigned_team_member_id" uuid,
	"status" "escalation_status" DEFAULT 'REQUESTED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "product_knowledge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"kind" "knowledge_kind" NOT NULL,
	"source" "knowledge_source" NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"page_url" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"normalized_url" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"allowed_domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"demo_instructions" text,
	"learning_status" "product_learning_status" DEFAULT 'NOT_STARTED' NOT NULL,
	"last_learned_at" timestamp with time zone,
	"test_username" text,
	"test_password_encrypted" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prospects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"company" text,
	"job_title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"role" "team_member_role" NOT NULL,
	"availability_status" "availability_status" DEFAULT 'AVAILABLE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversation_messages" ADD CONSTRAINT "conversation_messages_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_messages" ADD CONSTRAINT "conversation_messages_team_member_id_team_members_id_fk" FOREIGN KEY ("team_member_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_analytics" ADD CONSTRAINT "demo_analytics_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_sessions" ADD CONSTRAINT "demo_sessions_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_sessions" ADD CONSTRAINT "demo_sessions_prospect_id_prospects_id_fk" FOREIGN KEY ("prospect_id") REFERENCES "public"."prospects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demo_sessions" ADD CONSTRAINT "demo_sessions_assigned_team_member_id_team_members_id_fk" FOREIGN KEY ("assigned_team_member_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_assigned_team_member_id_team_members_id_fk" FOREIGN KEY ("assigned_team_member_id") REFERENCES "public"."team_members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_knowledge" ADD CONSTRAINT "product_knowledge_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_events" ADD CONSTRAINT "session_events_session_id_demo_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."demo_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_messages_session_sequence_idx" ON "conversation_messages" USING btree ("session_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "demo_sessions_room_name_unique" ON "demo_sessions" USING btree ("room_name");--> statement-breakpoint
CREATE INDEX "demo_sessions_status_idx" ON "demo_sessions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "demo_sessions_product_id_idx" ON "demo_sessions" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "escalations_session_id_idx" ON "escalations" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "escalations_status_idx" ON "escalations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "product_knowledge_product_id_idx" ON "product_knowledge" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "products_normalized_url_unique" ON "products" USING btree ("normalized_url");--> statement-breakpoint
CREATE INDEX "prospects_email_idx" ON "prospects" USING btree ("email");--> statement-breakpoint
CREATE INDEX "session_events_session_created_idx" ON "session_events" USING btree ("session_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_email_unique" ON "team_members" USING btree ("email");