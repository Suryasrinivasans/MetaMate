import {
  isTerminalSessionStatus,
  type ConversationMessage,
  type DemoLobby,
  type HandoffBundle,
  type IssuedJoinKey,
  type ProspectFeedbackRequest,
  type ScheduleDemoRequest,
  type ScheduleDemoResponse,
  type TeamMemberSummary,
} from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import type { SessionAccess } from '../middleware/auth.js';
import { getSessionContext } from '../storage/conversationStore.js';
import { listEscalationsForSession } from '../storage/escalationStore.js';
import { listKnowledge } from '../storage/productKnowledgeStore.js';
import { recordEvent } from '../storage/sessionEventStore.js';
import { findTeamMemberById, listTeamMembers } from '../storage/teamMemberStore.js';
import type { TeamMemberRow } from '../storage/schema.js';
import { logger } from '../utils/logger.js';
import type { StaffClaims } from '../utils/staffToken.js';
import { createDemoSession, issueHumanJoinKey } from './demoSessionService.js';
import { toTeamMemberSummary } from './dtoMappers.js';
import { getHandoffContext, getTranscript, requireEscalation } from './escalationService.js';
import { sendScheduleInvites } from './scheduleInvites.js';

/** Scoped read models and actions for the meeting pages (prospect / invited teammate) and scheduling. */

const HUMAN_KEY_TTL_SECONDS = 30 * 60;

function suggestionsFrom(titles: string[]): string[] {
  const shown = titles
    .map((title) => title.trim())
    .filter((title) => title.length > 0 && title.length <= 48)
    .slice(0, 3)
    .map((title) => `Show me ${title}`);
  return [...shown, 'What does it cost?', 'Talk to a human'];
}

export async function getLobby(access: SessionAccess): Promise<DemoLobby> {
  const ctx = await getSessionContext(access.session.id);
  if (!ctx) throw new AppError(404, 'NOT_FOUND', 'Demo session not found');
  const [standbyRow, knowledge] = await Promise.all([
    ctx.session.supportTeamMemberId ? findTeamMemberById(ctx.session.supportTeamMemberId) : Promise.resolve(null),
    listKnowledge(ctx.product.id).catch(() => []),
  ]);
  const role = access.kind === 'join' && access.grant.role === 'HUMAN' ? 'HUMAN' : 'PROSPECT';
  return {
    sessionId: ctx.session.id,
    role,
    status: ctx.session.status,
    type: ctx.session.type,
    scheduledFor: ctx.session.scheduledFor?.toISOString() ?? null,
    startedAt: ctx.session.startedAt?.toISOString() ?? null,
    endedAt: ctx.session.endedAt?.toISOString() ?? null,
    product: { id: ctx.product.id, name: ctx.product.name, url: ctx.product.url },
    prospect: { name: ctx.prospect.name, company: ctx.prospect.company },
    standby: standbyRow ? toTeamMemberSummary(standbyRow) : null,
    suggestions: suggestionsFrom(knowledge.filter((k) => k.kind !== 'NOTE').map((k) => k.title)),
  };
}

export function getSessionTranscript(sessionId: string): Promise<ConversationMessage[]> {
  return getTranscript(sessionId);
}

/** The invited teammate's brief: their newest live escalation in this session. */
export async function getHandoffForTeammate(sessionId: string, teamMemberId: string): Promise<HandoffBundle> {
  const escalations = await listEscalationsForSession(sessionId);
  const mine = escalations
    .filter((e) => e.assignedTeamMemberId === teamMemberId && (e.status === 'ASSIGNED' || e.status === 'ACCEPTED' || e.status === 'RESOLVED'))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const current = mine.find((e) => e.status !== 'RESOLVED') ?? mine[0];
  if (!current) throw new AppError(404, 'NO_HANDOFF', 'There is no handoff for you in this demo.');
  const [context, ctx] = await Promise.all([getHandoffContext(current.id), getSessionContext(sessionId)]);
  if (!ctx) throw new AppError(404, 'NOT_FOUND', 'Demo session not found');
  return {
    escalation: context.escalation,
    context,
    productName: ctx.product.name,
    prospect: { name: ctx.prospect.name, company: ctx.prospect.company },
  };
}

/** In-app equivalent of the emailed invite: only the signed-in assignee, only while the handoff is live. */
export async function issueJoinKeyForAssignee(escalationId: string, staff: StaffClaims): Promise<IssuedJoinKey> {
  const escalation = await requireEscalation(escalationId);
  if (!staff.teamMemberId || escalation.assignedTeamMemberId !== staff.teamMemberId) {
    throw new AppError(403, 'FORBIDDEN', 'This handoff is assigned to someone else.');
  }
  if (escalation.status !== 'ASSIGNED' && escalation.status !== 'ACCEPTED') {
    throw new AppError(409, 'ESCALATION_CLOSED', 'This handoff is no longer waiting for you.');
  }
  const ctx = await getSessionContext(escalation.sessionId);
  if (!ctx || isTerminalSessionStatus(ctx.session.status)) throw new AppError(409, 'SESSION_ENDED', 'This demo has already ended.');
  const joinKey = issueHumanJoinKey(escalation.sessionId, staff.teamMemberId, staff.name, HUMAN_KEY_TTL_SECONDS);
  return { sessionId: escalation.sessionId, joinKey, expiresAt: new Date(Date.now() + HUMAN_KEY_TTL_SECONDS * 1000).toISOString() };
}

/** Prospect wrap-up: stored as a session event (no email is sent; there is no email provider). */
export async function saveProspectFeedback(sessionId: string, feedback: ProspectFeedbackRequest): Promise<{ saved: true }> {
  await recordEvent(sessionId, 'prospect:feedback', {
    rating: feedback.rating ?? null,
    recapEmail: feedback.recapEmail ?? null,
    comment: feedback.comment ?? null,
  });
  logger.info('Prospect feedback saved', { sessionId, rated: feedback.rating !== undefined });
  return { saved: true };
}

async function chooseStandby(choice: ScheduleDemoRequest['supportTeamMemberId']): Promise<TeamMemberRow | null> {
  if (choice === null) return null;
  if (choice === 'auto') {
    const members = await listTeamMembers();
    return members.find((m) => m.availabilityStatus === 'AVAILABLE') ?? members.find((m) => m.availabilityStatus !== 'OFFLINE') ?? null;
  }
  const member = await findTeamMemberById(choice);
  if (!member) throw new AppError(400, 'VALIDATION_ERROR', 'supportTeamMemberId: team member not found');
  return member;
}

/** Admin books a demo: SCHEDULED session + room + prospect link, and (optionally) calendar invites. */
export async function scheduleDemo(request: ScheduleDemoRequest): Promise<ScheduleDemoResponse> {
  const scheduledFor = new Date(request.scheduledFor);
  if (Number.isNaN(scheduledFor.getTime())) throw new AppError(400, 'VALIDATION_ERROR', 'scheduledFor: must be a valid date');
  if (scheduledFor.getTime() < Date.now() - 5 * 60_000) throw new AppError(400, 'VALIDATION_ERROR', 'scheduledFor: must be in the future');
  const standby = await chooseStandby(request.supportTeamMemberId);
  const created = await createDemoSession(
    { productId: request.productId, prospect: request.prospect },
    { type: 'SCHEDULED', scheduledFor, supportTeamMemberId: standby?.id ?? null },
  );
  const invites = request.sendInvites
    ? await sendScheduleInvites({
        sessionId: created.session.id,
        prospect: created.prospect,
        standby,
        prospectJoinUrl: created.prospectJoinUrl,
        scheduledFor,
        durationMinutes: request.durationMinutes ?? 30,
      })
    : { prospect: 'NOT_REQUESTED' as const, support: 'NOT_REQUESTED' as const };
  const summary: TeamMemberSummary | null = standby ? toTeamMemberSummary(standby) : null;
  return { session: created.session, prospect: created.prospect, prospectJoinUrl: created.prospectJoinUrl, standby: summary, invites };
}
