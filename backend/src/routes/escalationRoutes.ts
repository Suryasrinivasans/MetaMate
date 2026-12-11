import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  isTerminalSessionStatus,
  type AcceptEscalationResponse,
  type ApiSuccessResponse,
  type BookFollowUpResponse,
  type ExpertInvitation,
  type FollowUpOptions,
  type HandoffContext,
  type ParticipantRole,
  type SessionEscalation,
} from '@metamate/shared';
import { isCalendarConfigured } from '../integrations/calendarClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { joinKeyFrom } from '../middleware/auth.js';
import { isOperatorRequest } from '../middleware/operatorAuth.js';
import { getSessionContext } from '../storage/conversationStore.js';
import { findJoinableEscalationForMember, listEscalationsForSession, setSessionCalendarEvent } from '../storage/escalationStore.js';
import { findTeamMemberById } from '../storage/teamMemberStore.js';
import type { EscalationRow } from '../storage/schema.js';
import { agentSay } from '../services/conversationService.js';
import { authorizeSessionParticipant, requireSession, type AuthorizedParticipant } from '../services/demoSessionService.js';
import { handBackFromApi } from '../services/demoOrchestratorService.js';
import { toEscalation, toTeamMemberSummary } from '../services/dtoMappers.js';
import {
  escalate,
  getHandoffContext,
  handoffs,
  listSessionEscalations,
  requireEscalation,
  toSessionEscalation,
} from '../services/escalationService.js';
import { findNextSlots, scheduleMeeting } from '../services/teamAvailabilityService.js';
import { logger } from '../utils/logger.js';

/**
 * Escalation API over Dev B's handoff coordinator. Every endpoint is authorised with the caller's demo
 * join key, as `Authorization: Bearer <joinKey>` or `joinKey` in the JSON body (what the web app sends) (the prospect's key, or the expert's invitation key):
 * signature, expiry, session and subject are verified exactly as for joining the call. The session's
 * escalation list also accepts the operator key. Join keys never appear in URLs or logs.
 */
export const escalationRoutes = Router();

const uuid = z.uuid();
function parseId(value: unknown): string {
  const parsed = uuid.safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid id');
  return parsed.data;
}
const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function participant(req: Request, sessionId: string, roles: readonly ParticipantRole[]): Promise<AuthorizedParticipant> {
  return authorizeSessionParticipant(sessionId, joinKeyFrom(req), roles);
}

function requireLiveSession(auth: AuthorizedParticipant): void {
  if (isTerminalSessionStatus(auth.session.status)) throw new AppError(409, 'SESSION_ENDED', 'This demo has already ended.');
}

function requireAssignee(auth: AuthorizedParticipant, escalation: EscalationRow): void {
  if (auth.grant.role !== 'HUMAN' || escalation.assignedTeamMemberId !== auth.grant.subject) {
    throw new AppError(403, 'NOT_ASSIGNEE', 'This hand-off is assigned to someone else.');
  }
}

/** Runs slow agent work (speech) after the response, so the button never waits on it. */
function inBackground(sessionId: string, label: string, work: () => Promise<unknown>): void {
  void work().catch((error: unknown) => logger.warn(label, { sessionId, error: errorMessage(error) }));
}

const questionSchema = z.object({ question: z.string().trim().min(1, 'question is required').max(1000) });
const followUpSchema = z.object({ start: z.iso.datetime({ offset: true }) });

/** Sessions with a follow-up booking in flight (a double click must not create two events). */
const booking = new Set<string>();

for (const prefix of ['/demo-sessions', '/sessions']) {
  /** Current and past hand-offs of the session, newest first, with the assignee's public summary (no email). */
  escalationRoutes.get(`${prefix}/:sessionId/escalations`, async (req, res) => {
    const sessionId = parseId(req.params.sessionId);
    if (isOperatorRequest(req)) await requireSession(sessionId);
    else await participant(req, sessionId, ['PROSPECT', 'HUMAN']);
    const body: ApiSuccessResponse<SessionEscalation[]> = ok(await listSessionEscalations(sessionId));
    res.set('Cache-Control', 'no-store').json(body);
  });

  /** The prospect's "Talk to a human" button. One hand-off at a time per session (409 ESCALATION_ACTIVE). */
  escalationRoutes.post(`${prefix}/:sessionId/escalate`, async (req, res) => {
    const sessionId = parseId(req.params.sessionId);
    const auth = await participant(req, sessionId, ['PROSPECT']);
    requireLiveSession(auth);
    const body = questionSchema.safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'Tell us briefly what you would like to ask (up to 1000 characters).');

    // The coordinator silences the agent itself for a real live handoff (owner + invitation).
    const outcome = await escalate({ sessionId, question: body.data.question, reason: 'Prospect asked for a human', category: 'HUMAN_REQUESTED' });
    if (outcome.kind === 'ALREADY_ACTIVE') {
      throw new AppError(409, 'ESCALATION_ACTIVE', 'A teammate has already been requested for this demo.');
    }
    inBackground(sessionId, 'Agent could not announce the hand-off', () => agentSay(sessionId, outcome.agentMessage));
    const result: ApiSuccessResponse<SessionEscalation> = ok(toSessionEscalation(outcome.escalation, outcome.assignee));
    res.status(201).json(result);
  });

  /** What an invited expert sees before joining: the session, the prospect and the hand-off they can join. */
  escalationRoutes.get(`${prefix}/:sessionId/invitation`, async (req, res) => {
    const sessionId = parseId(req.params.sessionId);
    const auth = await participant(req, sessionId, ['HUMAN']);
    requireLiveSession(auth);
    const [ctx, escalation] = await Promise.all([getSessionContext(sessionId), findJoinableEscalationForMember(sessionId, auth.grant.subject)]);
    if (!ctx || !auth.teamMember) throw new AppError(404, 'NOT_FOUND', 'Demo session not found');
    const body: ApiSuccessResponse<ExpertInvitation> = ok({
      session: { id: sessionId, status: auth.session.status },
      productName: ctx.product.name,
      prospect: { name: ctx.prospect.name, company: ctx.prospect.company },
      teamMember: toTeamMemberSummary(auth.teamMember),
      escalation: escalation ? toEscalation(escalation) : null,
    });
    res.set('Cache-Control', 'no-store').json(body);
  });

  /** Online follow-up scheduling (the "Expert unavailable" recovery path). */
  escalationRoutes.get(`${prefix}/:sessionId/follow-up`, async (req, res) => {
    const sessionId = parseId(req.params.sessionId);
    const auth = await participant(req, sessionId, ['PROSPECT']);
    const available = isCalendarConfigured();
    const booked = Boolean(auth.session.calendarEventId);
    const slots = available && !booked && !isTerminalSessionStatus(auth.session.status) ? (await findNextSlots(3)).map((slot) => slot.toISOString()) : [];
    const body: ApiSuccessResponse<FollowUpOptions> = ok({ available, booked, slots });
    res.set('Cache-Control', 'no-store').json(body);
  });

  escalationRoutes.post(`${prefix}/:sessionId/follow-up`, async (req, res) => {
    const sessionId = parseId(req.params.sessionId);
    const auth = await participant(req, sessionId, ['PROSPECT']);
    const parsed = followUpSchema.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'INVALID_BODY', 'Pick one of the offered times.');
    if (!isCalendarConfigured()) throw new AppError(503, 'CALENDAR_UNAVAILABLE', 'Online scheduling is not available on this server.');
    if (auth.session.calendarEventId) throw new AppError(409, 'FOLLOW_UP_EXISTS', 'A follow-up is already booked for this demo.');
    if (booking.has(sessionId)) throw new AppError(409, 'FOLLOW_UP_IN_PROGRESS', 'Your follow-up is already being booked.');

    booking.add(sessionId);
    try {
      const requested = new Date(parsed.data.start).getTime();
      // Re-check against live free/busy: only a currently offered slot can be booked.
      const slot = (await findNextSlots(6)).find((candidate) => candidate.getTime() === requested);
      if (!slot) throw new AppError(409, 'SLOT_UNAVAILABLE', 'That time is no longer available. Please pick another one.');
      const ctx = await getSessionContext(sessionId);
      if (!ctx) throw new AppError(404, 'NOT_FOUND', 'Demo session not found');
      const [latest] = await listEscalationsForSession(sessionId);
      const owner = latest?.assignedTeamMemberId ? await findTeamMemberById(latest.assignedTeamMemberId) : null;
      const event = await scheduleMeeting({
        start: slot,
        prospectName: ctx.prospect.name,
        prospectEmail: ctx.prospect.email,
        productName: ctx.product.name,
        owner,
        agenda: latest ? `Open question from the demo: ${latest.question}` : 'Follow-up product demo',
      });
      await setSessionCalendarEvent(sessionId, event.eventId);
      // Booked on screen: the agent must not keep asking for a day and time by voice.
      handoffs.setRescheduleOffer(sessionId, null);
      logger.info('Follow-up booked', { sessionId });
      const body: ApiSuccessResponse<BookFollowUpResponse> = ok({ scheduledFor: slot.toISOString() });
      res.status(201).json(body);
    } finally {
      booking.delete(sessionId);
    }
  });
}

/**
 * The invited expert confirms they are joining: checks the hand-off is still theirs and open, changes
 * nothing. The escalation becomes ACCEPTED only when their LiveKit participant actually enters the
 * room (handoff coordinator); they join through POST /demo-sessions/:id/join.
 */
escalationRoutes.post('/escalations/:id/accept', async (req, res) => {
  const escalation = await requireEscalation(parseId(req.params.id));
  const auth = await participant(req, escalation.sessionId, ['HUMAN']);
  requireLiveSession(auth);
  requireAssignee(auth, escalation);
  const joinable = await findJoinableEscalationForMember(escalation.sessionId, auth.grant.subject);
  if (joinable?.id !== escalation.id) throw new AppError(409, 'ESCALATION_CLOSED', 'This hand-off request is no longer active.');
  const body: ApiSuccessResponse<AcceptEscalationResponse> = ok({
    escalation: toEscalation(joinable),
    assignee: toTeamMemberSummary(auth.teamMember!),
  });
  res.set('Cache-Control', 'no-store').json(body);
});

/**
 * Ends the hand-off and resumes MetaMate: the same idempotent handback as the spoken "MetaMate, continue".
 * The assigned expert hands back ("Return to MetaMate"); the prospect may cancel while waiting
 * ("Continue with MetaMate"). Only the first call resumes the agent; repeats return the resolved
 * escalation. The demo and the LiveKit room continue; the expert may stay in the call or leave.
 */
escalationRoutes.post('/escalations/:id/resolve', async (req, res) => {
  const escalation = await requireEscalation(parseId(req.params.id));
  const auth = await participant(req, escalation.sessionId, ['PROSPECT', 'HUMAN']);
  requireLiveSession(auth);
  if (auth.grant.role === 'HUMAN') requireAssignee(auth, escalation);
  await handBackFromApi(escalation.sessionId, escalation.id, auth.grant.role === 'HUMAN' ? 'EXPERT' : 'PROSPECT');
  const resolved = await requireEscalation(escalation.id);
  const member = resolved.assignedTeamMemberId ? await findTeamMemberById(resolved.assignedTeamMemberId) : null;
  const body: ApiSuccessResponse<SessionEscalation> = ok(toSessionEscalation(resolved, member ?? null));
  res.json(body);
});

/** The briefing for the assigned expert: path covered, trigger, inferred interest, transcript. */
escalationRoutes.get('/escalations/:id/handoff-context', async (req, res) => {
  const escalation = await requireEscalation(parseId(req.params.id));
  const auth = await participant(req, escalation.sessionId, ['HUMAN']);
  requireAssignee(auth, escalation);
  const body: ApiSuccessResponse<HandoffContext> = ok(await getHandoffContext(escalation.id));
  res.set('Cache-Control', 'no-store').json(body);
});
