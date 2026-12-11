import {
  ACTIVE_ESCALATION_STATUSES,
  isActiveEscalationStatus,
  type BrowserActionCompletedPayload,
  type ConversationMessage,
  type EscalationCategory,
  type HandoffContext,
  type SessionEscalation,
  type TeamMemberRole,
} from '@metamate/shared';
import { groqJson } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { HANDOFF_BRIEFING_SYSTEM } from '../prompts/prompts.js';
import { getSessionContext, listMessages } from '../storage/conversationStore.js';
import {
  createEscalation,
  getEscalation,
  listEscalationsForSession,
  setSessionAssignee,
  updateEscalation,
  updateEscalationIf,
} from '../storage/escalationStore.js';
import { findTeamMemberById, findTeamMembersByIds } from '../storage/teamMemberStore.js';
import { listEvents } from '../storage/sessionEventStore.js';
import type { EscalationRow, TeamMemberRow } from '../storage/schema.js';
import { logger } from '../utils/logger.js';
import { setSessionStatusQuiet } from './agentState.js';
import { getBrowserState } from './browserAutomationService.js';
import { agentSay } from './conversationService.js';
import { createHumanInvitation } from './demoSessionService.js';
import { toEscalation, toMessage, toTeamMemberSummary } from './dtoMappers.js';
import { notifyExpert } from './expertNotificationService.js';
import { createHandoffCoordinator, type EscalationOutcome } from './handoffCoordinator.js';
import { publish, setStatus } from './sessionHooks.js';
import { pickOwnerNow } from './teamAvailabilityService.js';
import { findSessionById } from '../storage/sessionStore.js';

export { detectEscalationTrigger } from './escalationTriggers.js';
export type { EscalationKind, EscalationOutcome } from './handoffCoordinator.js';

export const ROLE_FOR_CATEGORY: Record<EscalationCategory, TeamMemberRole> = {
  PRICING: 'SALES',
  DISCOUNT: 'SALES',
  CONTRACT: 'ACCOUNT_MANAGER',
  LEGAL_COMPLIANCE: 'OPERATIONS',
  CUSTOM_INTEGRATION: 'PRODUCT_SPECIALIST',
  UNSUPPORTED_FEATURE: 'PRODUCT_SPECIALIST',
  BUSINESS_JUDGEMENT: 'BUSINESS_ANALYST',
  UNKNOWN_ANSWER: 'PRODUCT_SPECIALIST',
  HUMAN_REQUESTED: 'SALES',
};

/** Escalation statuses from which a handoff can still be resolved (handed back). */
const OPEN_STATUSES = ['REQUESTED', 'ASSIGNED', 'ACCEPTED', 'UNAVAILABLE'] as const;

async function inferInterest(sessionId: string, question: string): Promise<string> {
  try {
    const prospectLines = (await listMessages(sessionId)).filter((m) => m.speaker === 'PROSPECT').slice(-8).map((m) => m.text);
    const out = await groqJson<{ inferredInterest?: string }>([
      { role: 'system', content: HANDOFF_BRIEFING_SYSTEM },
      { role: 'user', content: `Trigger: <prospect>${question}</prospect>\nEarlier: <prospect>${prospectLines.join(' | ')}</prospect>` },
    ]);
    return out.inferredInterest?.trim() || 'Not yet clear';
  } catch {
    return 'Not yet clear';
  }
}

/** Returns an ESCALATING session to IN_PROGRESS (no-op otherwise, e.g. if it has ended meanwhile). */
async function returnSessionToDemo(sessionId: string): Promise<void> {
  const ctx = await getSessionContext(sessionId);
  if (ctx?.session.status === 'ESCALATING') await setStatus(sessionId, 'IN_PROGRESS');
}

/** Called when the coordinator hands control back (e.g. the expert left): registered by the orchestrator. */
type ResumeHandler = (sessionId: string, escalationId: string, line: string) => Promise<void>;
let resumeHandler: ResumeHandler | null = null;
export function setHandoffResumeHandler(handler: ResumeHandler | null): void {
  resumeHandler = handler;
}

/** The process-wide coordinator: one live handoff per session (Dev B's handoffCoordinator). */
export const handoffs = createHandoffCoordinator({
  async openEscalation(request) {
    const escalation = await createEscalation({
      sessionId: request.sessionId,
      question: request.question,
      reason: request.reason,
      category: request.category,
      requiredRole: request.requiredRole,
    });
    await setStatus(request.sessionId, 'ESCALATING');
    await publish(request.sessionId, 'escalation:requested', { escalation: toEscalation(escalation) });
    return escalation;
  },
  getEscalation,
  // Prefer the demo's standby Support person when they are available.
  async pickOwner(role, sessionId) {
    const session = await findSessionById(sessionId).catch(() => null);
    return pickOwnerNow(role, session?.supportTeamMemberId ?? null);
  },
  createInvitation: createHumanInvitation,
  async assign(escalation, member) {
    const updated = (await updateEscalation(escalation.id, { status: 'ASSIGNED', assignedTeamMemberId: member.id })) ?? escalation;
    await setSessionAssignee(escalation.sessionId, member.id);
    await publish(escalation.sessionId, 'escalation:assigned', { escalation: toEscalation(updated), assignee: toTeamMemberSummary(member) });
    return updated;
  },
  async markUnavailable(escalation) {
    // Compare-and-set: a handoff that was resolved meanwhile (e.g. the prospect cancelled) stays resolved.
    const updated = await updateEscalationIf(escalation.id, ACTIVE_ESCALATION_STATUSES, { status: 'UNAVAILABLE' });
    if (!updated) return (await getEscalation(escalation.id)) ?? escalation;
    await returnSessionToDemo(escalation.sessionId);
    await publish(escalation.sessionId, 'escalation:unavailable', { escalation: toEscalation(updated) });
    return updated;
  },
  async markAccepted(escalationId, teamMemberId) {
    const accepted = await acceptEscalation(escalationId, teamMemberId);
    await setStatus(accepted.sessionId, 'ESCALATING'); // no-op if already escalating
  },
  setQuiet: setSessionStatusQuiet,
  say: agentSay,
  async publishParticipant(sessionId, type, { identity, teamMemberId, escalationId }) {
    const member = teamMemberId ? await findTeamMemberById(teamMemberId) : null;
    await publish(sessionId, type, { participantIdentity: identity, teamMember: member ? toTeamMemberSummary(member) : null, escalationId });
  },
  async resume(sessionId, escalationId, line) {
    if (resumeHandler) await resumeHandler(sessionId, escalationId, line);
  },
  async notifyExpert({ escalation, member, invitation }) {
    const [ctx, browser] = await Promise.all([
      getSessionContext(escalation.sessionId),
      getBrowserState(escalation.sessionId).catch(() => null),
    ]);
    return notifyExpert({
      sessionId: escalation.sessionId,
      escalationId: escalation.id,
      member,
      question: escalation.question,
      productName: ctx?.product.name ?? 'product',
      prospectName: ctx?.prospect.name ?? null,
      currentPage: browser?.pageTitle ?? null,
      inviteUrl: invitation.inviteUrl,
      expiresAt: invitation.expiresAt,
    });
  },
});

/**
 * Starts an escalation, or returns the one already in progress for this session (ALREADY_ACTIVE).
 * LIVE_HANDOFF only when an owner was assigned AND a real invitation was created; the agent is then quiet.
 * Only while the demo is running: before the start nobody is there to hand over to, after the end nothing is.
 */
export async function escalate(input: {
  sessionId: string;
  question: string;
  reason: string;
  category: EscalationCategory;
}): Promise<EscalationOutcome> {
  const ctx = await getSessionContext(input.sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  if (ctx.session.status !== 'IN_PROGRESS' && ctx.session.status !== 'ESCALATING') {
    throw new AppError(409, 'SESSION_NOT_IN_PROGRESS', 'A teammate can only join once the demo has started.');
  }
  return handoffs.escalate({ ...input, requiredRole: ROLE_FOR_CATEGORY[input.category] });
}

/**
 * Marks the escalation ACCEPTED: the assigned expert is really in the call (called by the handoff
 * coordinator when their LiveKit participant joins; opening or "accepting" the invitation never does).
 * Also from UNAVAILABLE, for an expert who joins after the join timeout while the invitation is valid.
 * Idempotent while ACCEPTED; never reopens a RESOLVED escalation.
 */
export async function acceptEscalation(escalationId: string, teamMemberId: string): Promise<EscalationRow> {
  const existing = await getEscalation(escalationId);
  if (!existing) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  if (existing.assignedTeamMemberId !== teamMemberId) {
    throw new AppError(403, 'NOT_ASSIGNEE', 'This hand-off is assigned to someone else.');
  }
  if (existing.status === 'ACCEPTED') return existing;
  const updated = await updateEscalationIf(escalationId, ['ASSIGNED', 'UNAVAILABLE'], { status: 'ACCEPTED', acceptedAt: new Date() });
  if (!updated) {
    // Lost a race (resolved at the same moment, or a duplicate join event): report the final state.
    const latest = await getEscalation(escalationId);
    if (latest?.status === 'ACCEPTED') return latest;
    throw new AppError(409, 'ESCALATION_CLOSED', 'This hand-off request is no longer active.');
  }
  await setSessionAssignee(existing.sessionId, teamMemberId);
  await publish(existing.sessionId, 'escalation:accepted', { escalation: toEscalation(updated) });
  return updated;
}

/**
 * Idempotent: the first call marks it RESOLVED, returns the session to IN_PROGRESS and publishes
 * escalation:resolved (changed = true). Later calls return the resolved row unchanged (changed = false).
 * The orchestrator resumes the agent only when changed (see handBack).
 */
export async function resolveEscalation(escalationId: string): Promise<{ escalation: EscalationRow; changed: boolean }> {
  const updated = await updateEscalationIf(escalationId, OPEN_STATUSES, { status: 'RESOLVED', resolvedAt: new Date() });
  if (!updated) {
    const existing = await getEscalation(escalationId);
    if (!existing) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
    return { escalation: existing, changed: false };
  }
  // Closing an older escalation must not end a newer handoff that is still in progress.
  const current = handoffs.get(updated.sessionId);
  if (!current || current.escalationId === updated.id) await returnSessionToDemo(updated.sessionId);
  await publish(updated.sessionId, 'escalation:resolved', { escalation: toEscalation(updated) });
  return { escalation: updated, changed: true };
}

export async function requireEscalation(escalationId: string): Promise<EscalationRow> {
  const escalation = await getEscalation(escalationId);
  if (!escalation) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  return escalation;
}

/** The demo ended: forget its handoff state and close any hand-off still in progress (nobody can join an ended call). */
export async function closeEscalationsForEndedSession(sessionId: string): Promise<void> {
  handoffs.clearSession(sessionId);
  for (const row of await listEscalationsForSession(sessionId)) {
    if (!isActiveEscalationStatus(row.status)) continue;
    const closed = await updateEscalationIf(row.id, ACTIVE_ESCALATION_STATUSES, { status: 'RESOLVED', resolvedAt: new Date() });
    if (closed) logger.info('Closed hand-off of an ended demo', { sessionId, escalationId: row.id });
  }
}

/** Escalations of a session, newest first, each with its assignee's public summary (no email). */
export async function listSessionEscalations(sessionId: string): Promise<SessionEscalation[]> {
  const rows = await listEscalationsForSession(sessionId);
  const members = await findTeamMembersByIds(rows.flatMap((row) => (row.assignedTeamMemberId ? [row.assignedTeamMemberId] : [])));
  const byId = new Map(members.map((member) => [member.id, member]));
  return rows.map((row) => toSessionEscalation(row, row.assignedTeamMemberId ? byId.get(row.assignedTeamMemberId) ?? null : null));
}

export function toSessionEscalation(row: EscalationRow, assignee: TeamMemberRow | null): SessionEscalation {
  return { escalation: toEscalation(row), assignee: assignee ? toTeamMemberSummary(assignee) : null };
}

/** Full transcript with display names (prospect, MetaMate, teammates). */
export async function getTranscript(sessionId: string): Promise<ConversationMessage[]> {
  const [rows, ctx] = await Promise.all([listMessages(sessionId), getSessionContext(sessionId)]);
  const names = new Map<string, string>([['AGENT', 'MetaMate'], ['PROSPECT', ctx?.prospect.name ?? 'Prospect']]);
  const teammateIds = [...new Set(rows.flatMap((r) => (r.speaker === 'HUMAN' && r.teamMemberId ? [r.teamMemberId] : [])))];
  const teammates = new Map((await findTeamMembersByIds(teammateIds)).map((m) => [m.id, m.name]));
  return rows.map((r) => toMessage(r, r.speaker === 'HUMAN' ? (r.teamMemberId ? teammates.get(r.teamMemberId) ?? null : null) : names.get(r.speaker) ?? null));
}

/** The "handoff panel" for the joining teammate: path covered, trigger, inferred interest, transcript. */
export async function getHandoffContext(escalationId: string): Promise<HandoffContext> {
  const escalation = await requireEscalation(escalationId);
  const [transcript, events] = await Promise.all([getTranscript(escalation.sessionId), listEvents(escalation.sessionId)]);

  const path: HandoffContext['coveredPath'] = [];
  for (const e of events) {
    if (e.eventType !== 'browser:action-completed') continue;
    const state = (e.metadata as unknown as BrowserActionCompletedPayload).state;
    if (!state?.currentUrl || path.at(-1)?.url === state.currentUrl) continue;
    path.push({ title: state.pageTitle, url: state.currentUrl });
  }
  return {
    escalation: toEscalation(escalation),
    coveredPath: path,
    trigger: escalation.question,
    inferredInterest: await inferInterest(escalation.sessionId, escalation.question),
    transcript,
  };
}
