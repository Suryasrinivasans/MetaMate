import express, { Router } from 'express';
import { z } from 'zod';
import { isTerminalSessionStatus, type ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { authorizeSessionAccess, requireStaff } from '../middleware/auth.js';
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
 *
 * Access: control endpoints (learn, start, view, transcribe, end) are Admin only. A typed question needs
 * the prospect's join key (or Admin). A teammate line needs a HUMAN join key, and the team member comes
 * from that signed key, never from the body (so nobody can impersonate the expert to hand back).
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
demoRuntimeRoutes.post('/products/:productId/learn', requireStaff('ADMIN'), async (req, res) => {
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
  demoRuntimeRoutes.post(`${prefix}/start`, requireStaff('ADMIN'), async (req, res) => {
    const { liveUrl } = await startDemo(id(param(req, 'sessionId'), 'session id'));
    res.json(ok({ started: true, hasLiveView: Boolean(liveUrl) }));
  });

  demoRuntimeRoutes.get(`${prefix}/view`, requireStaff('ADMIN'), (req, res) => {
    const share = getScreenShare(id(param(req, 'sessionId'), 'session id'));
    if (!share) throw new AppError(404, 'NO_SCREEN_SHARE', 'No screen share for this session');
    res.json(ok(share));
  });

  demoRuntimeRoutes.post(`${prefix}/message`, async (req, res) => {
    const sessionId = id(param(req, 'sessionId'), 'session id');
    const body = z.object({ text: z.string().trim().min(1).max(1000), joinKey: z.string().max(2048).optional() }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'text (1-1000 chars) is required');
    const access = await authorizeSessionAccess(req, sessionId, { join: ['PROSPECT'], staff: ['ADMIN'] });
    if (isTerminalSessionStatus(access.session.status)) throw new AppError(409, 'SESSION_ENDED', 'This demo has already ended.');
    res.json(ok(await handleProspectText(sessionId, body.data.text)));
  });

  /** A teammate's utterance (until Phase 3 voice routing exists). "MetaMate, continue" resumes the agent. */
  demoRuntimeRoutes.post(`${prefix}/human-message`, async (req, res) => {
    const sessionId = id(param(req, 'sessionId'), 'session id');
    const body = z.object({ text: z.string().trim().min(1).max(1000), joinKey: z.string().max(2048).optional() }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'text is required');
    const access = await authorizeSessionAccess(req, sessionId, { join: ['HUMAN'] });
    if (access.kind !== 'join') throw new AppError(403, 'FORBIDDEN', 'Only the teammate in the call can do this.');
    const resumed = await handleHumanUtterance(sessionId, body.data.text, access.grant.subject, access.grant.name);
    res.json(ok({ resumed }));
  });

  /** Speech-to-text: raw audio body (audio/*), returns the transcript. */
  demoRuntimeRoutes.post(
    `${prefix}/transcribe`,
    requireStaff('ADMIN'),
    express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }),
    async (req, res) => {
      id(param(req, 'sessionId'), 'session id');
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError(400, 'INVALID_BODY', 'Audio body is required');
      const ext = String(req.headers['content-type'] ?? '').includes('wav') ? 'wav' : 'webm';
      res.json(ok({ text: await transcribeAudio(req.body, `audio.${ext}`) }));
    },
  );

  demoRuntimeRoutes.post(`${prefix}/end`, requireStaff('ADMIN'), async (req, res) => {
    await endDemo(id(param(req, 'sessionId'), 'session id'));
    res.json(ok({ ended: true }));
  });
}

/** Express 5 types templated-path params loosely; read them explicitly. */
function param(req: { params: unknown }, name: string): unknown {
  return (req.params as Record<string, unknown>)[name];
}
