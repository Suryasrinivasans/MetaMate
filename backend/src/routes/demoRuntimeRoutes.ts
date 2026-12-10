import express, { Router } from 'express';
import { z } from 'zod';
import type { ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { endDemo, handleProspectMessage, startDemo } from '../services/demoOrchestratorService.js';
import { learnProduct } from '../services/productLearningService.js';
import { getBrowserViewUrl } from '../services/screenShareService.js';
import { transcribeAudio } from '../services/conversationService.js';

/**
 * AI runtime endpoints (Dev B). Dev A's session/product routes can call the same services directly
 * instead; these exist so the AI journey is testable end to end on its own.
 */
export const demoRuntimeRoutes = Router();

const uuid = z.uuid();
function id(value: unknown, label: string): string {
  const parsed = uuid.safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', `Invalid ${label}`);
  return parsed.data;
}
const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });

demoRuntimeRoutes.post('/products/:productId/learn', async (req, res) => {
  const force = z.object({ force: z.boolean().optional() }).safeParse(req.body ?? {});
  res.json(ok(await learnProduct(id(req.params.productId, 'product id'), { force: force.success ? force.data.force : false })));
});

demoRuntimeRoutes.post('/sessions/:sessionId/runtime/start', async (req, res) => {
  const { liveUrl } = await startDemo(id(req.params.sessionId, 'session id'));
  res.json(ok({ started: true, hasLiveView: Boolean(liveUrl) }));
});

demoRuntimeRoutes.get('/sessions/:sessionId/runtime/view', (req, res) => {
  const url = getBrowserViewUrl(id(req.params.sessionId, 'session id'));
  if (!url) throw new AppError(404, 'NO_LIVE_VIEW', 'No live browser view for this session');
  res.json(ok({ liveUrl: url }));
});

demoRuntimeRoutes.post('/sessions/:sessionId/runtime/message', async (req, res) => {
  const body = z.object({ text: z.string().min(1).max(1000) }).safeParse(req.body);
  if (!body.success) throw new AppError(400, 'INVALID_BODY', 'text (1-1000 chars) is required');
  res.json(ok(await handleProspectMessage(id(req.params.sessionId, 'session id'), body.data.text)));
});

/** Speech-to-text: raw audio body (audio/webm etc.), returns the transcript. */
demoRuntimeRoutes.post(
  '/sessions/:sessionId/runtime/transcribe',
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }),
  async (req, res) => {
    id(req.params.sessionId, 'session id');
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError(400, 'INVALID_BODY', 'Audio body is required');
    res.json(ok({ text: await transcribeAudio(req.body) }));
  },
);

demoRuntimeRoutes.post('/sessions/:sessionId/runtime/end', async (req, res) => {
  await endDemo(id(req.params.sessionId, 'session id'));
  res.json(ok({ ended: true }));
});
