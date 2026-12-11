import {
  isTerminalSessionStatus,
  type BrowserActionCompletedPayload,
  type ConversationMessage,
  type EscalationCategory,
  type HandoffContext,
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
import { listEvents } from '../storage/sessionEventStore.js';
import type { EscalationRow } from '../storage/schema.js';
import { setSessionStatusQuiet } from './agentState.js';
import { getBrowserState } from './browserAutomationService.js';
import { createHumanInvitation } from './demoSessionService.js';
import { toEscalation, toMessage, toTeamMemberSummary } from './dtoMappers.js';
import { notifyExpert } from './expertNotificationService.js';
import { createHandoffCoordinator, type EscalationOutcome } from './handoffCoordinator.js';
import { publish, setStatus } from './sessionHooks.js';
import { pickOwnerNow } from './teamAvailabilityService.js';
import { findTeamMemberById } from '../storage/teamMemberStore.js';
import { findSessionById } from '../storage/sessionStore.js';
import { agentSay } from './conversationService.js';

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

/** Called when the coordinator hands control back (e.g. the expert left): registered by the orchestrator. */
type ResumeHandler = (sessionId: string, escalationId: string, line: string) => Promise<void>;
let resumeHandler: ResumeHandler | null = null;
export function setHandoffResumeHandler(handler: ResumeHandler | null): void {
  resumeHandler = handler;
}

/** The process-wide coordinator: one live handoff per session. */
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
    const updated = (await updateEscalation(escalation.id, { status: 'UNAVAILABLE' })) ?? escalation;
    await publish(escalation.sessionId, 'escalation:requested', { escalation: toEscalation(updated) });
    await setStatus(escalation.sessionId, 'IN_PROGRESS');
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
 */
export async function escalate(input: {
  sessionId: string;
  question: string;
  reason: string;
  category: EscalationCategory;
}): Promise<EscalationOutcome> {
  const ctx = await getSessionContext(input.sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
  if (isTerminalSessionStatus(ctx.session.status)) throw new AppError(409, 'SESSION_ENDED', 'This demo has already ended.');
  return handoffs.escalate({ ...input, requiredRole: ROLE_FOR_CATEGORY[input.category] });
}

/** Marks the escalation ACCEPTED (the expert is really in the call). Used by the join lifecycle. */
export async function acceptEscalation(escalationId: string, teamMemberId: string): Promise<EscalationRow> {
  const existing = await getEscalation(escalationId);
  if (!existing) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  if (existing.status === 'RESOLVED') throw new AppError(409, 'ESCALATION_CLOSED', 'Escalation is already resolved');
  const updated = await updateEscalation(escalationId, { status: 'ACCEPTED', assignedTeamMemberId: teamMemberId, acceptedAt: new Date() });
  if (!updated) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  await setSessionAssignee(existing.sessionId, teamMemberId);
  await publish(existing.sessionId, 'escalation:accepted', { escalation: toEscalation(updated) });
  return updated;
}

/**
 * Idempotent: the first call marks it RESOLVED, returns the session to IN_PROGRESS and publishes
 * escalation:resolved (changed = true). Later calls return the resolved row unchanged (changed = false).
 * The orchestrator resumes the agent only when changed (see onEscalationResolved).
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
  if (!current || current.escalationId === updated.id) await setStatus(updated.sessionId, 'IN_PROGRESS');
  await publish(updated.sessionId, 'escalation:resolved', { escalation: toEscalation(updated) });
  return { escalation: updated, changed: true };
}

export async function requireEscalation(escalationId: string): Promise<EscalationRow> {
  const escalation = await getEscalation(escalationId);
  if (!escalation) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  return escalation;
}

export const listSessionEscalations = listEscalationsForSession;

/** Full transcript with display names, for the joining teammate. */
export async function getTranscript(sessionId: string): Promise<ConversationMessage[]> {
  const [rows, ctx] = await Promise.all([listMessages(sessionId), getSessionContext(sessionId)]);
  const names = new Map<string, string>([['AGENT', 'MetaMate'], ['PROSPECT', ctx?.prospect.name ?? 'Prospect']]);
  return rows.map((r) => toMessage(r, names.get(r.speaker) ?? null));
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
