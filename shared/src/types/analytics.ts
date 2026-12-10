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
