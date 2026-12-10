import { WS_EVENTS, type EscalationCategory, type TeamMemberRole } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import {
  createEscalation,
  getEscalation,
  listEscalationsForSession,
  setSessionAssignee,
  setSessionCalendarEvent,
  updateEscalation,
} from '../storage/escalationStore.js';
import { getSessionContext } from '../storage/conversationStore.js';
import type { EscalationRow } from '../storage/schema.js';
import { emitSessionEvent, setStatus } from './sessionHooks.js';
import { findNextSlots, pickOwnerNow, scheduleMeeting } from './teamAvailabilityService.js';

const ROLE_FOR_CATEGORY: Record<EscalationCategory, TeamMemberRole> = {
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
 * Deterministic safety net that runs before the LLM: sensitive topics always escalate,
 * even if the model would have tried to answer.
 */
const KEYWORD_RULES: Array<{ pattern: RegExp; category: EscalationCategory }> = [
  { pattern: /\b(discount|coupon|negotiat\w*)\b/i, category: 'DISCOUNT' },
  { pattern: /\b(pric(e|es|ing)|cost|quote|how much)\b/i, category: 'PRICING' },
  { pattern: /\b(contract|msa|sla|renewal|terms and conditions)\b/i, category: 'CONTRACT' },
  { pattern: /\b(gdpr|hipaa|soc ?2|iso ?27001|compliance|legal|dpa)\b/i, category: 'LEGAL_COMPLIANCE' },
  { pattern: /\b(talk|speak) to (a |an )?(human|person|someone|rep|sales)\b|\bhuman\b.*\bplease\b/i, category: 'HUMAN_REQUESTED' },
];

export function detectSensitiveCategory(text: string): EscalationCategory | null {
  return KEYWORD_RULES.find((r) => r.pattern.test(text))?.category ?? null;
}

export interface EscalationOutcome {
  escalation: EscalationRow;
  /** Line the agent should say to the prospect. */
  agentMessage: string;
}

/**
 * Creates the escalation, tries to assign an available owner, and otherwise books a follow-up.
 * Never claims a human joined unless one was actually assigned.
 */
export async function escalate(input: {
  sessionId: string;
  question: string;
  reason: string;
  category: EscalationCategory;
}): Promise<EscalationOutcome> {
  const ctx = await getSessionContext(input.sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');

  const requiredRole = ROLE_FOR_CATEGORY[input.category];
  let escalation = await createEscalation({
    sessionId: input.sessionId,
    question: input.question,
    reason: input.reason,
    category: input.category,
    requiredRole,
  });
  await setStatus(input.sessionId, 'ESCALATING');
  await emitSessionEvent(input.sessionId, WS_EVENTS.ESCALATION_REQUESTED, { escalationId: escalation.id, category: input.category });

  const owner = await pickOwnerNow(requiredRole);
  if (owner.member) {
    escalation = (await updateEscalation(escalation.id, { status: 'ASSIGNED', assignedTeamMemberId: owner.member.id })) ?? escalation;
    await setSessionAssignee(input.sessionId, owner.member.id);
    await emitSessionEvent(input.sessionId, WS_EVENTS.ESCALATION_ASSIGNED, {
      escalationId: escalation.id,
      teamMemberId: owner.member.id,
      teamMemberName: owner.member.name,
      availabilityBasis: owner.basis,
    });
    return {
      escalation,
      agentMessage: `That's one for ${owner.member.name} on our team. I've asked them to join us right now. One moment.`,
    };
  }

  escalation = (await updateEscalation(escalation.id, { status: 'UNAVAILABLE' })) ?? escalation;
  await emitSessionEvent(input.sessionId, WS_EVENTS.ESCALATION_REQUESTED, { escalationId: escalation.id, unavailable: true });
  await setStatus(input.sessionId, 'IN_PROGRESS');
  let slotNote = 'Nobody from the team is free right now, so I\'ll make sure someone follows up with you.';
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
      slotNote = `Nobody from the team is free right now, so I've booked a follow-up for ${slot.toUTCString()} and sent you an invite.`;
    }
  } catch {
    /* calendar unavailable: keep the generic follow-up message; error already logged */
  }
  return { escalation, agentMessage: slotNote };
}

export async function acceptEscalation(escalationId: string, teamMemberId: string): Promise<EscalationRow> {
  const existing = await getEscalation(escalationId);
  if (!existing) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  if (existing.status === 'RESOLVED') throw new AppError(409, 'ESCALATION_CLOSED', 'Escalation is already resolved');
  const updated = await updateEscalation(escalationId, { status: 'ACCEPTED', assignedTeamMemberId: teamMemberId, acceptedAt: new Date() });
  if (!updated) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  await setSessionAssignee(existing.sessionId, teamMemberId);
  await emitSessionEvent(existing.sessionId, WS_EVENTS.ESCALATION_ACCEPTED, { escalationId, teamMemberId });
  return updated;
}

export async function resolveEscalation(escalationId: string): Promise<EscalationRow> {
  const existing = await getEscalation(escalationId);
  if (!existing) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  const updated = await updateEscalation(escalationId, { status: 'RESOLVED', resolvedAt: new Date() });
  if (!updated) throw new AppError(404, 'ESCALATION_NOT_FOUND', 'Escalation not found');
  await setStatus(existing.sessionId, 'IN_PROGRESS');
  await emitSessionEvent(existing.sessionId, WS_EVENTS.ESCALATION_RESOLVED, { escalationId });
  return updated;
}

export const listSessionEscalations = listEscalationsForSession;
