import type { ConversationMessage } from './conversation.js';
import type { DemoSession } from './demoSession.js';
import type { TeamMemberRole, TeamMemberSummary } from './teamMember.js';

/** Why the AI handed off (spec FR-08). Same values as the DB enum. */
export const ESCALATION_CATEGORIES = [
  'PRICING',
  'DISCOUNT',
  'CONTRACT',
  'LEGAL_COMPLIANCE',
  'CUSTOM_INTEGRATION',
  'UNSUPPORTED_FEATURE',
  'BUSINESS_JUDGEMENT',
  'UNKNOWN_ANSWER',
  'HUMAN_REQUESTED',
] as const;
export type EscalationCategory = (typeof ESCALATION_CATEGORIES)[number];

/**
 * REQUESTED -> ASSIGNED -> ACCEPTED -> RESOLVED
 * REQUESTED -> UNAVAILABLE (no suitable person free; the question is recorded)
 * ASSIGNED  -> UNAVAILABLE (not accepted within ESCALATION_ACCEPT_TIMEOUT_SECONDS)
 * REQUESTED/ASSIGNED -> RESOLVED (the prospect cancelled and continued with MetaMate)
 * RESOLVED and UNAVAILABLE are final.
 */
export const ESCALATION_STATUSES = ['REQUESTED', 'ASSIGNED', 'ACCEPTED', 'RESOLVED', 'UNAVAILABLE'] as const;
export type EscalationStatus = (typeof ESCALATION_STATUSES)[number];

export interface Escalation {
  id: string;
  sessionId: string;
  /** The prospect's question that triggered the hand-off. */
  question: string;
  /** Short explanation of why a human is needed. */
  reason: string;
  category: EscalationCategory;
  requiredRole: TeamMemberRole;
  assignedTeamMemberId: string | null;
  status: EscalationStatus;
  /** ISO-8601 timestamps */
  createdAt: string;
  acceptedAt: string | null;
  resolvedAt: string | null;
}

/** Statuses in which a hand-off is still in progress. At most one per session at a time. */
export const ACTIVE_ESCALATION_STATUSES = ['REQUESTED', 'ASSIGNED', 'ACCEPTED'] as const satisfies readonly EscalationStatus[];

export function isActiveEscalationStatus(status: EscalationStatus): boolean {
  return (ACTIVE_ESCALATION_STATUSES as readonly EscalationStatus[]).includes(status);
}

/**
 * An ASSIGNED escalation that is not accepted within this time becomes UNAVAILABLE (backend timer).
 * Clients may show a countdown from `createdAt`; they must never change state themselves.
 */
export const ESCALATION_ACCEPT_TIMEOUT_SECONDS = 180;

/**
 * If the accepted expert leaves the call without handing back, the backend waits this long for them
 * to rejoin (e.g. a page reload), then resolves the escalation and MetaMate resumes.
 */
export const HUMAN_REJOIN_GRACE_SECONDS = 45;

/** An escalation plus the public summary of whoever it is assigned to (no email). */
export interface SessionEscalation {
  escalation: Escalation;
  assignee: TeamMemberSummary | null;
}

// ---------- Escalation API (all calls authorised with the caller's join key: `Authorization: Bearer <joinKey>`) ----------

/** POST /api/demo-sessions/:id/escalate (PROSPECT): the "Talk to a human" button. Returns SessionEscalation. */
export interface RequestEscalationRequest {
  question: string;
}

/**
 * GET /api/demo-sessions/:id/invitation (HUMAN): what the invited expert sees before joining.
 * `escalation` is the active hand-off assigned to this expert, or null if there is none any more.
 */
export interface ExpertInvitation {
  session: { id: string; status: DemoSession['status'] };
  productName: string;
  prospect: { name: string; company: string | null };
  teamMember: TeamMemberSummary;
  escalation: Escalation | null;
}

/** POST /api/escalations/:id/accept (HUMAN, the assignee). The expert then joins via /demo-sessions/:id/join. */
export interface AcceptEscalationResponse {
  escalation: Escalation;
  assignee: TeamMemberSummary;
}

/** GET /api/demo-sessions/:id/follow-up (PROSPECT): online scheduling options. */
export interface FollowUpOptions {
  /** False when no calendar is configured on the server: online booking is not possible. */
  available: boolean;
  /** True when a follow-up event was already created for this session (invite sent). */
  booked: boolean;
  /** ISO-8601 start times of free 30-minute slots. Empty when `booked` or not `available`. */
  slots: string[];
}

/** POST /api/demo-sessions/:id/follow-up (PROSPECT). `start` must be one of the offered slots. */
export interface BookFollowUpRequest {
  start: string;
}

export interface BookFollowUpResponse {
  /** ISO-8601 */
  scheduledFor: string;
}

/**
 * GET /api/team-members/invitations (operator only): links for experts with a live hand-off.
 * There is no notification provider yet, so the operator console is how the link reaches the expert.
 * `inviteUrl` contains a join key in its #fragment: show it only to operators.
 */
export interface ExpertInvitationLink {
  escalation: Escalation;
  teamMember: TeamMemberSummary;
  productName: string;
  prospectName: string;
  inviteUrl: string;
  /** ISO-8601 */
  expiresAt: string;
}

/** escalation:requested, escalation:accepted, escalation:resolved, escalation:unavailable */
export interface EscalationEventPayload {
  escalation: Escalation;
}

/** escalation:assigned. `assignee` has no email because prospects receive this event. */
export interface EscalationAssignedPayload {
  escalation: Escalation;
  assignee: TeamMemberSummary;
}

/** human:joined / human:left */
export interface HumanParticipantPayload {
  participantIdentity: string;
  teamMember: TeamMemberSummary | null;
  escalationId: string | null;
}

/**
 * Briefing for the teammate joining a live call (docs/user-flow: "handoff panel").
 * Built by Dev B from stored events and transcript; Dev A renders it.
 */
export interface HandoffContext {
  escalation: Escalation;
  /** Pages shown so far, in order (the "path through the product"). */
  coveredPath: Array<{ title: string | null; url: string | null }>;
  /** The question or topic that triggered the escalation. */
  trigger: string;
  /** One-line inference of what the prospect cares about. */
  inferredInterest: string;
  transcript: ConversationMessage[];
}
