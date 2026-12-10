import { Router } from 'express';
import { z } from 'zod';
import type { ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { getSessionContext } from '../storage/conversationStore.js';
import { setSessionStatusQuiet } from '../services/agentState.js';
import { agentSay } from '../services/conversationService.js';
import { onEscalationResolved } from '../services/demoOrchestratorService.js';
import {
  acceptEscalation,
  escalate,
  getHandoffContext,
  listSessionEscalations,
  resolveEscalation,
} from '../services/escalationService.js';
import { toEscalation } from '../services/dtoMappers.js';

export const escalationRoutes = Router();

function parseId(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid id');
  return parsed.data;
}
const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });

for (const prefix of ['/demo-sessions', '/sessions']) {
  escalationRoutes.get(`${prefix}/:sessionId/escalations`, async (req, res) => {
    res.json(ok((await listSessionEscalations(parseId(req.params.sessionId))).map(toEscalation)));
  });

  /** Manual "Talk to a human" button (RequestEscalationRequest). */
  escalationRoutes.post(`${prefix}/:sessionId/escalate`, async (req, res) => {
    const sessionId = parseId(req.params.sessionId);
    const body = z.object({ question: z.string().min(1).max(1000) }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'question is required');
    if (!(await getSessionContext(sessionId))) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');
    const outcome = await escalate({ sessionId, question: body.data.question, reason: 'Prospect asked for a human', category: 'HUMAN_REQUESTED' });
    await agentSay(sessionId, outcome.agentMessage);
    if (outcome.kind === 'LIVE_HANDOFF') setSessionStatusQuiet(sessionId, true, outcome.escalation.id);
    res.json(ok(toEscalation(outcome.escalation)));
  });
}

/** The handoff panel for the joining teammate. */
escalationRoutes.get('/escalations/:id/handoff-context', async (req, res) => {
  res.json(ok(await getHandoffContext(parseId(req.params.id))));
});

escalationRoutes.post('/escalations/:id/accept', async (req, res) => {
  const body = z.object({ teamMemberId: z.uuid() }).safeParse(req.body);
  if (!body.success) throw new AppError(400, 'INVALID_BODY', 'teamMemberId is required');
  res.json(ok(toEscalation(await acceptEscalation(parseId(req.params.id), body.data.teamMemberId))));
});

/** Marks resolved and resumes the agent with a one-line recap. */
escalationRoutes.post('/escalations/:id/resolve', async (req, res) => {
  const resolved = await resolveEscalation(parseId(req.params.id));
  await onEscalationResolved(resolved.sessionId);
  res.json(ok(toEscalation(resolved)));
});
