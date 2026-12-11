import {
  ACTIVE_ESCALATION_STATUSES,
  isActiveEscalationStatus,
  type BrowserActionCompletedPayload,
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
  findActiveEscalationForSession,
  getEscalation,
  listEscalationsForSession,
  setSessionAssignee,
  setSessionCalendarEvent,
  updateEscalation,
  updateEscalationIfStatus,
} from '../storage/escalationStore.js';
import { findTeamMembersByIds } from '../storage/teamMemberStore.js';
import { listEvents } from '../storage/sessionEventStore.js';
import type { EscalationRow, TeamMemberRow } from '../storage/schema.js';
import { logger } from '../utils/logger.js';
import { toEscalation, toMessage, toTeamMemberSummary } from './dtoMappers.js';
import { publish, setStatus } from './sessionHooks.js';
import { findNextSlots, pickOwnerNow, scheduleMeeting } from './teamAvailabilityService.js';

export { detectEscalationTrigger } from './escalationTriggers.js';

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

/**
 * LIVE_HANDOFF  - an available owner was assigned; a human is expected in the room (agent goes quiet).
 * FOLLOW_UP     - nobody available; a calendar follow-up was booked (or attempted). No human is joining.
 */
export type EscalationKind = 'LIVE_HANDOFF' | 'FOLLOW_UP';

export interface EscalationOutcome {
  kind: EscalationKind;
  escalation: EscalationRow;
  assignee: TeamMemberRow | null;
  /** True if a calendar event was actually created (never implies a live handoff). */
  followUpBooked: boolean;
  /** Line the agent says to the prospect. */
  agentMessage: string;
}

async function inferInterest(sessionId: string, question: string, memberName: string | null): Promise<{ interest: string; spoken: string }> {
  try {
    const prospectLines = (await listMessages(sessionId)).filter((m) => m.speaker === 'PROSPECT').slice(-8).map((m) => m.text);
    const out = await groqJson<{ inferredInterest?: string; spokenBriefing?: string }>([
      { role: 'system', content: HANDOFF_BRIEFING_SYSTEM },
      { role: 'user', content: `Teammate: ${memberName ?? 'a specialist'}\nTrigger: <prospect>${question}</prospect>\nEarlier: <prospect>${prospectLines.join(' | ')}</prospect>` },
    ]);
    return { interest: out.inferredInterest?.trim() || 'Not yet clear', spoken: out.spokenBriefing?.trim() || '' };
  } catch {
    return { interest: 'Not yet clear', spoken: '' };
  }
}

/** Sessions with an escalate() call in flight: stops two near-simultaneous requests creating two hand-offs. */
const escalating = new Set<string>();

/**
 * Creates the escalation, tries to assign an available owner, otherwise books a follow-up.
 * At most one active hand-off per session: a second request gets 409 ESCALATION_ACTIVE.
 */
export async function escalate(input: {
  sessionId: string;
  question: string;
  reason: string;
  category: EscalationCategory;
}): Promise<EscalationOutcome> {
  if (escalating.has(input.sessionId)) {
    throw new AppError(409, 'ESCALATION_ACTIVE', 'A teammate has already been requested for this demo.');
  }
  escalating.add(input.sessionId);
  try {
    return await escalateOnce(input);
  } finally {
    escalating.delete(input.sessionId);
  }
}

async function escalateOnce(input: {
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
  if (await findActiveEscalationForSession(input.sessionId)) {
    throw new AppError(409, 'ESCALATION_ACTIVE', 'A teammate has already been requested for this demo.');
  }

  const requiredRole = ROLE_FOR_CATEGORY[input.category];
  let escalation = await createEscalation({
    sessionId: input.sessionId,
    question: input.question,
    reason: input.reason,
    category: input.category,
    requiredRole,
  });
  await setStatus(input.sessionId, 'ESCALATING');
  await publish(input.sessionId, 'escalation:requested', { escalation: toEscalation(escalation) });

  const owner = await pickOwnerNow(requiredRole);
  if (owner.member) {
    escalation = (await updateEscalation(escalation.id, { status: 'ASSIGNED', assignedTeamMemberId: owner.member.id })) ?? escalation;
    await setSessionAssignee(input.sessionId, owner.member.id);
    await publish(input.sessionId, 'escalation:assigned', {
      escalation: toEscalation(escalation),
      assignee: toTeamMemberSummary(owner.member),
    });
    const briefing = await inferInterest(input.sessionId, input.question, owner.member.name);
    const spoken =
      briefing.spoken ||
      `I'm bringing in ${owner.member.name} from our ${owner.member.role.replace(/_/g, ' ').toLowerCase()} team for this one.`;
    logger.info('Live handoff requested', { sessionId: input.sessionId, escalationId: escalation.id, basis: owner.basis });
    return { kind: 'LIVE_HANDOFF', escalation, assignee: owner.member, followUpBooked: false, agentMessage: spoken };
  }

  escalation = (await updateEscalation(escalation.id, { status: 'UNAVAILABLE' })) ?? escalation;
  await setStatus(input.sessionId, 'IN_PROGRESS');
  await publish(input.sessionId, 'escalation:unavailable', { escalation: toEscalation(escalation) });

  let message = "Nobody from the team is available right now, so I'll make sure someone follows up with you.";
  let followUpBooked = false;
  try {
    const [slot] = await findNextSlots(1);
    if (slot) {
      const event = await scheduleMeeting({
        start: slot,
        prospectName: ctx.prospect.name,
        prospectEmail: ctx.prospect.email,
        productName: ctx.product.name,
        owner: null,
        agenda: `Open question from the demo: ${input.question}`,
      });
      await setSessionCalendarEvent(input.sessionId, event.eventId);
      followUpBooked = true;
      message = `Nobody from the team is available right now, so I've booked a follow-up for ${slot.toUTCString()} and sent you an invite.`;
    }
  } catch {
    /* calendar unavailable: keep the generic message; the error is already logged */
  }
  return { kind: 'FOLLOW_UP', escalation, assignee: null, followUpBooked, agentMessage: message };
}

/**
 * The assignee accepts the hand-off (ASSIGNED -> ACCEPTED). Repeating it while ACCEPTED is a no-op,
 * so a reload can rejoin. Only the assigned member may accept; callers check authorisation first.
 */
export async function acceptEscalation(escalationId: string, teamMemberId: string): Promise<EscalationRow> {
  const existing = await getEscalation(escalationId);
  if (!existing) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  if (existing.assignedTeamMemberId !== teamMemberId) {
    throw new AppError(403, 'NOT_ASSIGNEE', 'This hand-off is assigned to someone else.');
  }
  if (existing.status === 'ACCEPTED') return existing;
  if (existing.status !== 'ASSIGNED') {
    throw new AppError(409, 'ESCALATION_CLOSED', 'This hand-off request is no longer active.');
  }
  const updated = await updateEscalationIfStatus(escalationId, ['ASSIGNED'], { status: 'ACCEPTED', acceptedAt: new Date() });
  if (!updated) {
    // Lost a race (timed out or cancelled at the same moment, or a double click): report the final state.
    const latest = await getEscalation(escalationId);
    if (latest?.status === 'ACCEPTED') return latest;
    throw new AppError(409, 'ESCALATION_CLOSED', 'This hand-off request is no longer active.');
  }
  await setSessionAssignee(existing.sessionId, teamMemberId);
  await publish(existing.sessionId, 'escalation:accepted', { escalation: toEscalation(updated) });
  return updated;
}

/** Returns an ESCALATING session to IN_PROGRESS (no-op otherwise, e.g. if it has ended meanwhile). */
async function returnSessionToDemo(sessionId: string): Promise<void> {
  const ctx = await getSessionContext(sessionId);
  if (ctx?.session.status === 'ESCALATING') await setStatus(sessionId, 'IN_PROGRESS');
}

/**
 * Marks resolved (from REQUESTED/ASSIGNED/ACCEPTED) and returns the session to IN_PROGRESS.
 * Idempotent: an already RESOLVED escalation is returned unchanged with `changed: false`.
 * The orchestrator resumes the agent (see onEscalationResolved).
 */
export async function resolveEscalation(escalationId: string): Promise<{ escalation: EscalationRow; changed: boolean }> {
  const existing = await getEscalation(escalationId);
  if (!existing) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  if (existing.status === 'RESOLVED') return { escalation: existing, changed: false };
  if (existing.status === 'UNAVAILABLE') throw new AppError(409, 'ESCALATION_CLOSED', 'This hand-off request is no longer active.');
  const updated = await updateEscalationIfStatus(escalationId, ACTIVE_ESCALATION_STATUSES, { status: 'RESOLVED', resolvedAt: new Date() });
  if (!updated) {
    const latest = await getEscalation(escalationId);
    if (latest?.status === 'RESOLVED') return { escalation: latest, changed: false };
    throw new AppError(409, 'ESCALATION_CLOSED', 'This hand-off request is no longer active.');
  }
  await returnSessionToDemo(existing.sessionId);
  await publish(existing.sessionId, 'escalation:resolved', { escalation: toEscalation(updated) });
  return { escalation: updated, changed: true };
}

/**
 * The assignee did not accept in time: ASSIGNED -> UNAVAILABLE, session back to IN_PROGRESS.
 * Returns null if it was no longer ASSIGNED (accepted or cancelled meanwhile).
 */
export async function expireUnacceptedEscalation(escalationId: string): Promise<EscalationRow | null> {
  const updated = await updateEscalationIfStatus(escalationId, ['ASSIGNED'], { status: 'UNAVAILABLE' });
  if (!updated) return null;
  await returnSessionToDemo(updated.sessionId);
  await publish(updated.sessionId, 'escalation:unavailable', { escalation: toEscalation(updated) });
  logger.info('Hand-off not accepted in time', { sessionId: updated.sessionId, escalationId });
  return updated;
}

/** The demo ended: any hand-off still in progress is closed (no human can join an ended call). */
export async function closeEscalationsForEndedSession(sessionId: string): Promise<void> {
  for (const row of await listEscalationsForSession(sessionId)) {
    if (!isActiveEscalationStatus(row.status)) continue;
    await updateEscalationIfStatus(row.id, ACTIVE_ESCALATION_STATUSES, { status: 'RESOLVED', resolvedAt: new Date() });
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

/** The "handoff panel" for the joining teammate: path covered, trigger, inferred interest, transcript. */
export async function getHandoffContext(escalationId: string): Promise<HandoffContext> {
  const escalation = await getEscalation(escalationId);
  if (!escalation) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  const [rows, events] = await Promise.all([listMessages(escalation.sessionId), listEvents(escalation.sessionId)]);
  const ctx = await getSessionContext(escalation.sessionId);

  const path: HandoffContext['coveredPath'] = [];
  for (const e of events) {
    if (e.eventType !== 'browser:action-completed') continue;
    const state = (e.metadata as unknown as BrowserActionCompletedPayload).state;
    if (!state?.currentUrl || path.at(-1)?.url === state.currentUrl) continue;
    path.push({ title: state.pageTitle, url: state.currentUrl });
  }
  const names = new Map<string, string>([['AGENT', 'MetaMate'], ['PROSPECT', ctx?.prospect.name ?? 'Prospect']]);
  const { interest } = await inferInterest(escalation.sessionId, escalation.question, null);
  return {
    escalation: toEscalation(escalation),
    coveredPath: path,
    trigger: escalation.question,
    inferredInterest: interest,
    transcript: rows.map((r) => toMessage(r, names.get(r.speaker) ?? null)),
  };
}
