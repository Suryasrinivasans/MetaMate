import { Router } from 'express';
import { z } from 'zod';
import type { ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { acceptEscalation, listSessionEscalations, resolveEscalation } from '../services/escalationService.js';

export const escalationRoutes = Router();

const idSchema = z.uuid();
function parseId(value: unknown): string {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid id');
  return parsed.data;
}
const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });

escalationRoutes.get('/sessions/:sessionId/escalations', async (req, res) => {
  res.json(ok(await listSessionEscalations(parseId(req.params.sessionId))));
});

escalationRoutes.post('/escalations/:id/accept', async (req, res) => {
  const body = z.object({ teamMemberId: z.uuid() }).safeParse(req.body);
  if (!body.success) throw new AppError(400, 'INVALID_BODY', 'teamMemberId is required');
  res.json(ok(await acceptEscalation(parseId(req.params.id), body.data.teamMemberId)));
});

escalationRoutes.post('/escalations/:id/resolve', async (req, res) => {
  res.json(ok(await resolveEscalation(parseId(req.params.id))));
});
