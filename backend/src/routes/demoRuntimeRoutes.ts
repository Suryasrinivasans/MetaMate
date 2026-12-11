import express, { Router } from 'express';
import { z } from 'zod';
import type { ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { transcribeAudio } from '../services/conversationService.js';
import { endDemo, handleHumanUtterance, handleProspectText, startDemo } from '../services/demoOrchestratorService.js';
import { learnProduct, startLearning } from '../services/productLearningService.js';
import { getKokoroStatus } from '../integrations/kokoroClient.js';
import { getTtsUsage } from '../integrations/ttsClient.js';
import { getScreenShare } from '../services/screenShareService.js';

/**
 * AI runtime endpoints (Dev B). Mounted under /api/demo-sessions/:sessionId/runtime/* (planned
 * shape) and /api/sessions/:sessionId/runtime/* (Phase-1 alias, kept until Dev A switches).
 * Dev A's session routes may call the same services directly instead.
 */
export const demoRuntimeRoutes = Router();

function id(value: unknown, label: string): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', `Invalid ${label}`);
  return parsed.data;
}
const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });
const PREFIXES = ['/demo-sessions/:sessionId/runtime', '/sessions/:sessionId/runtime'];

/** Voice readiness: confirm state === 'ready' before starting a demo. Counters only, no secrets. */
demoRuntimeRoutes.get('/tts/status', (_req, res) => {
  res.json(ok({ kokoro: getKokoroStatus(), usage: getTtsUsage() }));
});

/**
 * Starts learning in the background: 202 { started: true }, then poll GET /api/products/:id/knowledge/status.
 * Already-learned products answer 200 { reused: true, items } without browsing. 409 if a run is in progress.
 * ?wait=true learns synchronously and returns the result (dev CLI and tests).
 */
demoRuntimeRoutes.post('/products/:productId/learn', async (req, res) => {
  const productId = id(req.params.productId, 'product id');
  const body = z.object({ force: z.boolean().optional() }).safeParse(req.body ?? {});
  const options = { force: body.success ? body.data.force : false };
  if (req.query['wait'] === 'true') {
    res.json(ok(await learnProduct(productId, options)));
    return;
  }
  const result = await startLearning(productId, options);
  res.status('started' in result ? 202 : 200).json(ok(result));
});

for (const prefix of PREFIXES) {
  demoRuntimeRoutes.post(`${prefix}/start`, async (req, res) => {
    const { liveUrl } = await startDemo(id(param(req, 'sessionId'), 'session id'));
    res.json(ok({ started: true, hasLiveView: Boolean(liveUrl) }));
  });

  demoRuntimeRoutes.get(`${prefix}/view`, (req, res) => {
    const share = getScreenShare(id(param(req, 'sessionId'), 'session id'));
    if (!share) throw new AppError(404, 'NO_SCREEN_SHARE', 'No screen share for this session');
    res.json(ok(share));
  });

  demoRuntimeRoutes.post(`${prefix}/message`, async (req, res) => {
    const body = z.object({ text: z.string().min(1).max(1000) }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'text (1-1000 chars) is required');
    res.json(ok(await handleProspectText(id(param(req, 'sessionId'), 'session id'), body.data.text)));
  });

  /** A teammate's utterance (until Phase 3 voice routing exists). "MetaMate, continue" resumes the agent. */
  demoRuntimeRoutes.post(`${prefix}/human-message`, async (req, res) => {
    const body = z.object({ text: z.string().min(1).max(1000), teamMemberId: z.uuid(), name: z.string().nullable().optional() }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'text and teamMemberId are required');
    const resumed = await handleHumanUtterance(id(param(req, 'sessionId'), 'session id'), body.data.text, body.data.teamMemberId, body.data.name ?? null);
    res.json(ok({ resumed }));
  });

  /** Speech-to-text: raw audio body (audio/*), returns the transcript. */
  demoRuntimeRoutes.post(
    `${prefix}/transcribe`,
    express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }),
    async (req, res) => {
      id(param(req, 'sessionId'), 'session id');
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError(400, 'INVALID_BODY', 'Audio body is required');
      const ext = String(req.headers['content-type'] ?? '').includes('wav') ? 'wav' : 'webm';
      res.json(ok({ text: await transcribeAudio(req.body, `audio.${ext}`) }));
    },
  );

  demoRuntimeRoutes.post(`${prefix}/end`, async (req, res) => {
    await endDemo(id(param(req, 'sessionId'), 'session id'));
    res.json(ok({ ended: true }));
  });
}

/** Express 5 types templated-path params loosely; read them explicitly. */
function param(req: { params: unknown }, name: string): unknown {
  return (req.params as Record<string, unknown>)[name];
}
