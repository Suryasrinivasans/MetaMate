import type { SessionStatus } from '../constants/sessionStatuses.js';
import type { DemoSession, DemoSessionType } from './demoSession.js';
import type { Escalation, HandoffContext } from './escalation.js';
import type { CreateProspectRequest, Prospect } from './prospect.js';
import type { TeamMemberSummary } from './teamMember.js';

/**
 * POST /api/demo-sessions/:id/lobby { joinKey }: what a link holder (prospect or invited teammate)
 * sees before joining. Scoped to that one session; no other session, client or team data.
 */
export interface DemoLobby {
  sessionId: string;
  role: 'PROSPECT' | 'HUMAN';
  status: SessionStatus;
  type: DemoSessionType;
  /** ISO-8601 */
  scheduledFor: string | null;
  startedAt: string | null;
  endedAt: string | null;
  product: { id: string; name: string; url: string };
  prospect: { name: string; company: string | null };
  /** Support person on standby for this demo (scheduled demos), if any. */
  standby: TeamMemberSummary | null;
  /** Suggested questions, from what MetaMate learned about the product. */
  suggestions: string[];
}

/** POST /api/demo-sessions/:id/handoff { joinKey }: the invited teammate's brief, before and during the call. */
export interface HandoffBundle {
  escalation: Escalation;
  context: HandoffContext;
  productName: string;
  prospect: { name: string; company: string | null };
}

/** POST /api/escalations/:id/join-key: issued in-app to the signed-in assignee (same key as the emailed link). */
export interface IssuedJoinKey {
  sessionId: string;
  joinKey: string;
  /** ISO-8601 */
  expiresAt: string;
}

/** POST /api/demo-sessions/:id/feedback { joinKey, ... }: the prospect's wrap-up (stored as a session event). */
export interface ProspectFeedbackRequest {
  /** 1-5 */
  rating?: number;
  recapEmail?: string;
  comment?: string;
}

/** Outcome of a calendar invite. Never reported as SENT unless the provider accepted it. */
export type InviteDeliveryStatus = 'SENT' | 'NOT_CONFIGURED' | 'FAILED' | 'SKIPPED_TEST_ADDRESS' | 'NOT_REQUESTED';

/** POST /api/demo-sessions/schedule (Admin) */
export interface ScheduleDemoRequest {
  productId: string;
  prospect: CreateProspectRequest;
  /** ISO-8601, in the future */
  scheduledFor: string;
  durationMinutes?: number;
  /** A team member id, 'auto' (MetaMate picks someone available), or null (no standby). */
  supportTeamMemberId: string | 'auto' | null;
  /** Send Google Calendar invites (prospect: their link; support: a dashboard link). */
  sendInvites?: boolean;
}

export interface ScheduleDemoResponse {
  session: DemoSession;
  prospect: Prospect;
  /** Prospect's personal link. Show it to the admin once; it is a bearer secret. */
  prospectJoinUrl: string;
  standby: TeamMemberSummary | null;
  invites: { prospect: InviteDeliveryStatus; support: InviteDeliveryStatus };
}
