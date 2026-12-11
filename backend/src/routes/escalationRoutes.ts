import { Router } from 'express';
import { z } from 'zod';
import { isTerminalSessionStatus, type AcceptEscalationResponse, type ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { authorizeSessionAccess } from '../middleware/auth.js';
import { getSessionContext } from '../storage/conversationStore.js';
import { agentSay } from '../services/conversationService.js';
import { joinDemoSession } from '../services/demoSessionService.js';
import { handBack } from '../services/demoOrchestratorService.js';
import { authorizeJoinKey } from '../services/escalationAuth.js';
import {
  escalate,
  getHandoffContext,
  getTranscript,
  listSessionEscalations,
  requireEscalation,
} from '../services/escalationService.js';
import { toEscalation } from '../services/dtoMappers.js';

/**
 * Escalation API. Every action is authorised with the caller's existing join key (sent in the JSON
 * body, never in a URL): the prospect's key to ask for a human, the ASSIGNED expert's key for context
 * and handback. The status list needs this session's join key (bearer) or staff access.
 */
export const escalationRoutes = Router();

function parseId(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid id');
  return parsed.data;
}
const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });
const joinKeySchema = z.string().min(1).max(2048);

function parseJoinKey(body: unknown): string {
  const parsed = z.object({ joinKey: joinKeySchema }).safeParse(body);
  if (!parsed.success) throw new AppError(400, 'INVALID_BODY', 'joinKey is required');
  return parsed.data.joinKey;
}

/** Loads the escalation and checks the key belongs to the expert it is assigned to. */
async function requireAssignedExpert(escalationId: string, joinKey: string) {
  const escalation = await requireEscalation(escalationId);
  authorizeJoinKey(joinKey, { sessionId: escalation.sessionId, roles: ['HUMAN'], assignedTeamMemberId: escalation.assignedTeamMemberId });
  return escalation;
}

for (const prefix of ['/demo-sessions', '/sessions']) {
  escalationRoutes.get(`${prefix}/:sessionId/escalations`, async (req, res) => {
    const sessionId = parseId(req.params.sessionId);
    await authorizeSessionAccess(req, sessionId, { join: ['PROSPECT', 'HUMAN'], staff: ['ADMIN', 'SUPPORT'] });
    res.json(ok((await listSessionEscalations(sessionId)).map(toEscalation)));
  });

  /** Manual "Talk to a human" button (RequestEscalationRequest + the prospect's join key). */
  escalationRoutes.post(`${prefix}/:sessionId/escalate`, async (req, res) => {
    const sessionId = parseId(req.params.sessionId);
    const body = z.object({ question: z.string().trim().min(1).max(1000), joinKey: joinKeySchema }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'question and joinKey are required');
    const ctx = await getSessionContext(sessionId);
    if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
    authorizeJoinKey(body.data.joinKey, { sessionId, roles: ['PROSPECT'], prospectId: ctx.session.prospectId });
    if (isTerminalSessionStatus(ctx.session.status)) throw new AppError(409, 'SESSION_ENDED', 'This demo has already ended.');

    const outcome = await escalate({ sessionId, question: body.data.question, reason: 'Prospect asked for a human', category: 'HUMAN_REQUESTED' });
    await agentSay(sessionId, outcome.agentMessage); // '' when a handoff was already in progress
    res.json(ok(toEscalation(outcome.escalation)));
  });
}

/**
 * The assigned expert opens the handoff: LiveKit connection + escalation + transcript.
 * This does NOT count as the expert joining; only their arrival in the LiveKit room does.
 */
escalationRoutes.post('/escalations/:id/accept', async (req, res) => {
  const joinKey = parseJoinKey(req.body);
  const escalation = await requireAssignedExpert(parseId(req.params.id), joinKey);
  if (escalation.status === 'RESOLVED') throw new AppError(409, 'ESCALATION_CLOSED', 'This escalation has already been handed back.');
  const [join, transcript] = await Promise.all([joinDemoSession(escalation.sessionId, joinKey), getTranscript(escalation.sessionId)]);
  res.set('Cache-Control', 'no-store');
  const data: AcceptEscalationResponse = { join, escalation: toEscalation(escalation), transcript };
  res.json(ok(data));
});

/** The handoff panel for the assigned expert (was an unauthenticated GET). */
escalationRoutes.post('/escalations/:id/handoff-context', async (req, res) => {
  const escalation = await requireAssignedExpert(parseId(req.params.id), parseJoinKey(req.body));
  res.set('Cache-Control', 'no-store');
  res.json(ok(await getHandoffContext(escalation.id)));
});

/**
 * Handback by the assigned expert (same path as saying "MetaMate, continue"). Idempotent: only the first
 * call resumes the agent and speaks the recap; repeats return the resolved escalation unchanged.
 */
escalationRoutes.post('/escalations/:id/resolve', async (req, res) => {
  const escalation = await requireAssignedExpert(parseId(req.params.id), parseJoinKey(req.body));
  await handBack(escalation.sessionId, { escalationId: escalation.id, actor: { kind: 'API' } });
  res.json(ok(toEscalation(await requireEscalation(escalation.id))));
});
