import type { ConversationMessage } from './conversation.js';
import type { JoinDemoSessionResponse } from './demoSession.js';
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

// ---------- PROPOSED (pending Dev B agreement) ----------

/** POST /api/demo-sessions/:id/escalate: the prospect's "Talk to a human" button. */
export interface RequestEscalationRequest {
  question: string;
}

/**
 * POST /api/escalations/:id/accept: returned to the team member who opened the join link.
 * Gives them the room connection plus context.
 */
export interface AcceptEscalationResponse {
  join: JoinDemoSessionResponse;
  escalation: Escalation;
  transcript: ConversationMessage[];
}

/** escalation:requested, escalation:accepted, escalation:resolved */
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
