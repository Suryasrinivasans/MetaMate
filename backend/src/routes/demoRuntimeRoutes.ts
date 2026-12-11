import express, { Router, type Request } from 'express';
import { z } from 'zod';
import type { ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { isOperatorRequest, requireOperator } from '../middleware/operatorAuth.js';
import { assertSameTeamMember, authorizeRuntime, type RuntimeAction, type RuntimeCaller } from '../services/runtimeAuth.js';
import { findSessionById } from '../storage/sessionStore.js';
import { findTeamMemberById } from '../storage/teamMemberStore.js';
import { joinKeyFrom } from '../middleware/auth.js';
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
 * Every route is authorised (see services/runtimeAuth.ts): the caller's join key or the operator key as
 * `Authorization: Bearer` (the web app sends join keys as `joinKey` in the JSON body). Tests and CLIs call the services directly; there is no HTTP bypass.
 */
export const demoRuntimeRoutes = Router();

function id(value: unknown, label: string): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', `Invalid ${label}`);
  return parsed.data;
}
const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });
/** Authorises a runtime call for the session in the URL; identity comes only from the credentials. */
async function authorize(req: Request, action: RuntimeAction): Promise<{ sessionId: string; caller: RuntimeCaller }> {
  const sessionId = id(param(req, 'sessionId'), 'session id');
  const caller = await authorizeRuntime(sessionId, joinKeyFrom(req), action, {
    isOperator: () => isOperatorRequest(req),
    findSessionProspectId: async (sid) => (await findSessionById(sid))?.prospectId ?? null,
    findTeamMemberName: async (memberId) => (await findTeamMemberById(memberId))?.name ?? null,
  });
  return { sessionId, caller };
}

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
demoRuntimeRoutes.post('/products/:productId/learn', requireOperator, async (req, res) => {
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
    const { sessionId } = await authorize(req, 'start');
    const { liveUrl } = await startDemo(sessionId);
    res.json(ok({ started: true, hasLiveView: Boolean(liveUrl) }));
  });

  /** Operator only: in fallback mode the share carries the provider live-view URL, which controls the browser. */
  demoRuntimeRoutes.get(`${prefix}/view`, async (req, res) => {
    const { sessionId } = await authorize(req, 'view');
    const share = getScreenShare(sessionId);
    if (!share) throw new AppError(404, 'NO_SCREEN_SHARE', 'No screen share for this session');
    res.json(ok(share));
  });

  demoRuntimeRoutes.post(`${prefix}/message`, async (req, res) => {
    const { sessionId } = await authorize(req, 'message');
    const body = z.object({ text: z.string().trim().min(1).max(1000), joinKey: z.string().max(2048).optional() }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'text (1-1000 chars) is required');
    res.json(ok(await handleProspectText(sessionId, body.data.text)));
  });

  /**
   * A teammate's typed line. "MetaMate, continue" resumes the agent. The speaker is the teammate named in
   * the HUMAN join key; a `teamMemberId` in the body is accepted only if it is that same member, and any
   * `name` in the body is ignored (the name comes from the team table).
   */
  demoRuntimeRoutes.post(`${prefix}/human-message`, async (req, res) => {
    const { sessionId, caller } = await authorize(req, 'human-message');
    const body = z.object({ text: z.string().trim().min(1).max(1000), joinKey: z.string().max(2048).optional(), teamMemberId: z.uuid().optional(), name: z.string().nullable().optional() }).safeParse(req.body);
    if (!body.success) throw new AppError(400, 'INVALID_BODY', 'text (1-1000 chars) is required');
    assertSameTeamMember(caller, body.data.teamMemberId);
    if (caller.kind !== 'HUMAN') throw new AppError(403, 'FORBIDDEN', 'This join link does not allow that action.');
    const resumed = await handleHumanUtterance(sessionId, body.data.text, caller.teamMemberId, caller.name);
    res.json(ok({ resumed }));
  });

  /** Speech-to-text: raw audio body (audio/*), returns the transcript. */
  demoRuntimeRoutes.post(
    `${prefix}/transcribe`,
    // Authorise before reading up to 10 MB of audio.
    async (req, _res, next) => {
      await authorize(req, 'transcribe');
      next();
    },
    express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError(400, 'INVALID_BODY', 'Audio body is required');
      const ext = String(req.headers['content-type'] ?? '').includes('wav') ? 'wav' : 'webm';
      res.json(ok({ text: await transcribeAudio(req.body, `audio.${ext}`) }));
    },
  );

  demoRuntimeRoutes.post(`${prefix}/end`, async (req, res) => {
    const { sessionId } = await authorize(req, 'end');
    await endDemo(sessionId);
    res.json(ok({ ended: true }));
  });
}

/** Express 5 types templated-path params loosely; read them explicitly. */
function param(req: { params: unknown }, name: string): unknown {
  return (req.params as Record<string, unknown>)[name];
}
