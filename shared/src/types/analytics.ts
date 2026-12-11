import type { DemoSession } from './demoSession.js';
import type { ConversationMessage } from './conversation.js';
import type { Escalation, EscalationCategory } from './escalation.js';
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
