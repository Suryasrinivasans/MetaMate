import type { DemoSession } from './demoSession.js';
import type { ConversationMessage } from './conversation.js';
import type { Escalation, EscalationCategory } from './escalation.js';
import type { ProductLearningStatus } from './product.js';
import type { TeamMemberSummary } from './teamMember.js';

export interface SessionEvent {
  id: string;
  sessionId: string;
  /** Usually a WebSocketEventType, e.g. 'browser:action-completed'. */
  eventType: string;
  /** ISO-8601 timestamp */
  timestamp: string;
  metadata: Record<string, unknown>;
}

export interface DemoAnalytics {
  sessionId: string;
  durationSeconds: number;
  questionsAsked: string[];
  featuresDemonstrated: string[];
  escalationCount: number;
  unansweredQuestions: string[];
  productFeedback: string[];
  summary: string;
  /** e.g. 'INTERESTED', 'NEEDS_FOLLOW_UP', 'NOT_A_FIT' (free text for now). */
  outcome: string | null;
  /** ISO-8601 timestamp */
  generatedAt: string;
}

// ---------- Reports (staff only) ----------

/** One curated timeline entry. Built from an allowlist of event types; never raw event metadata. */
export interface CallTimelineEntry {
  /** ISO-8601 */
  at: string;
  kind: 'session' | 'page' | 'question' | 'handoff' | 'feedback' | 'issue';
  label: string;
}

export interface ProspectFeedback {
  rating: number | null;
  comment: string | null;
  recapEmail: string | null;
  /** ISO-8601 */
  at: string;
}

/** GET /api/demo-sessions/:id/report: Admin, or Support who took part in the call. */
export interface CallReport {
  session: DemoSession;
  productName: string;
  prospect: { name: string; email: string; company: string | null; jobTitle: string | null };
  standby: TeamMemberSummary | null;
  /** null until analytics are generated (the session must have ended). */
  analytics: DemoAnalytics | null;
  escalations: Array<{ escalation: Escalation; assignee: TeamMemberSummary | null }>;
  transcript: ConversationMessage[];
  pagesShown: Array<{ title: string | null; url: string | null }>;
  timeline: CallTimelineEntry[];
  feedback: ProspectFeedback | null;
}

/** GET /api/analytics/overview (Admin). Everything is computed from stored data; empty means no data. */
export interface AnalyticsOverview {
  totals: {
    demos: number;
    completed: number;
    live: number;
    upcoming: number;
    /** Demos where a teammate took a handoff (escalation ACCEPTED or RESOLVED). */
    humanAssisted: number;
    /** Over demos that have generated analytics; null when none. */
    avgDurationSeconds: number | null;
    questions: number;
    unanswered: number;
    averageRating: number | null;
    ratings: number;
  };
  /** Last 14 days, oldest first, by local server date (YYYY-MM-DD). */
  byDay: Array<{ date: string; demos: number; humanAssisted: number }>;
  experts: Array<{ member: TeamMemberSummary; handoffs: number; resolved: number }>;
  topics: Array<{ category: EscalationCategory; count: number }>;
  clients: Array<{ name: string; company: string | null; demos: number }>;
  recent: Array<{ sessionId: string; at: string; kind: 'demo' | 'handoff' | 'feedback'; text: string }>;
  nextActions: Array<{ sessionId: string; prospectName: string; reason: string }>;
}

/** GET /api/products/:id/knowledge/status: the real learning state of a product. */
export interface ProductLearningStatusResponse {
  learningStatus: ProductLearningStatus;
  lastLearnedAt: string | null;
  knowledgeCount: number;
  /** True when the last learning run skipped pages the AI could not analyse. */
  partial: boolean;
  /** Pages analysed/skipped in the last learning run (null if not learned by a run). */
  coverage: { pagesAnalysed: number; pagesSkipped: number } | null;
}

/** POST /api/products/:id/learn: 202 { started } or 200 { reused, items } (already learned). */
export type StartLearningResponse = { started: true } | { reused: boolean; items: number };

/** One demo session with the names an operator needs (never the prospect's email). */
export interface DemoSessionSummary {
  session: DemoSession;
  productName: string;
  prospect: { name: string; company: string | null };
  /** endedAt - startedAt, else the analytics report's duration; null if unknown. */
  durationSeconds: number | null;
  escalationCount: number;
  /** Escalations nobody could take live (UNAVAILABLE). */
  unansweredCount: number;
  /** An expert really joined (an escalation reached ACCEPTED). */
  humanAssisted: boolean;
  followUpBooked: boolean;
  analyticsReady: boolean;
}

export type AnalyticsActivityKind = 'DEMO_COMPLETED' | 'DEMO_FAILED' | 'EXPERT_JOINED' | 'UNANSWERED';

export interface AnalyticsActivity {
  kind: AnalyticsActivityKind;
  /** ISO-8601 timestamp */
  at: string;
  sessionId: string;
  prospectName: string;
  productName: string;
  /** EXPERT_JOINED */
  expertName?: string;
  /** EXPERT_JOINED / UNANSWERED */
  category?: EscalationCategory;
  /** UNANSWERED: the question nobody could answer live. */
  question?: string;
}

/** Dev A operator overview (analyticsOverviewService). Not served over HTTP: the Admin UI uses AnalyticsOverview. */
export interface OperatorAnalyticsOverview {
  generatedAt: string;
  /** Sessions that actually started. */
  demosRun: number;
  /** Oldest first, 7 entries (YYYY-MM-DD, UTC), demos started that day. */
  demosLast7Days: { date: string; count: number }[];
  avgDurationSeconds: number | null;
  followUpsBooked: number;
  /** Sum of prospect questions in generated reports. */
  questionsAsked: number;
  /** Escalations nobody could take live (UNAVAILABLE). */
  unansweredQuestions: number;
  /** Ended demos that ran, split by whether an expert joined. */
  endedDemos: number;
  metamateOnly: number;
  humanAssisted: number;
  activity: AnalyticsActivity[];
  clients: { name: string; company: string | null; demos: number }[];
  experts: { teamMember: TeamMemberSummary; handoffs: number }[];
  topics: { category: EscalationCategory; count: number }[];
  /** Newest first. */
  sessions: DemoSessionSummary[];
}
