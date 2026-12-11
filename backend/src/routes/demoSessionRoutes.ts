import { Router } from 'express';
import { z } from 'zod';
import type {
  ApiSuccessResponse,
  ConversationMessage,
  CreateDemoSessionRequest,
  CreateDemoSessionResponse,
  DemoSession,
  JoinDemoSessionRequest,
  JoinDemoSessionResponse,
} from '@metamate/shared';
import { requireOperator } from '../middleware/operatorAuth.js';
import { validate } from '../middleware/validateRequest.js';
import { authorizeSessionAccess, requireStaff } from '../middleware/auth.js';
import { listDemoSessions } from '../services/analyticsOverviewService.js';
import { getTranscript } from '../services/escalationService.js';
import { bearerToken } from '../utils/authHeader.js';
import {
  authorizeSessionParticipant,
  createDemoSession,
  endDemoSession,
  getDemoSession,
  joinDemoSession,
  startDemoSession,
} from '../services/demoSessionService.js';

/**
 * Demo session API (Dev A). Join keys arrive in the JSON body only (never in URLs or logs).
 * There is no request field for the participant role: it comes from the signed join key.
 */
export const demoSessionRoutes = Router();

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

const createSessionSchema = z.strictObject({
  productId: z.uuid({ error: 'productId must be a valid UUID' }),
  prospect: z.strictObject({
    name: z.string().trim().min(1, 'is required').max(200),
    email: z.string().trim().max(320).pipe(z.email({ error: 'must be a valid email address' })),
    company: optionalText(200),
    jobTitle: optionalText(200),
  }),
}) satisfies z.ZodType<CreateDemoSessionRequest>;

const joinKeySchema = z.strictObject({
  joinKey: z.string().min(1, 'is required').max(2048),
}) satisfies z.ZodType<JoinDemoSessionRequest>;

const sessionIdParamsSchema = z.object({ id: z.uuid({ error: 'Session id must be a valid UUID' }) });

const ok = <T>(data: T, message?: string): ApiSuccessResponse<T> => (message ? { success: true, data, message } : { success: true, data });

/** Instant demo / Admin test call. Prospects never create sessions: they arrive through a scoped link. */
demoSessionRoutes.post('/', requireStaff('ADMIN'), async (req, res) => {
  const input = validate(createSessionSchema, req.body);
  const body: ApiSuccessResponse<CreateDemoSessionResponse> = ok(await createDemoSession(input));
  res.status(201).json(body);
});

const listQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });

/** Operator (Admin sign-in or OPERATOR_API_KEY): newest sessions first. The web app uses GET /api/demo-sessions in directoryRoutes, mounted earlier. Join keys and calendar ids are never part of DemoSession. */
demoSessionRoutes.get('/', requireOperator, async (req, res) => {
  const { limit } = validate(listQuerySchema, req.query);
  const body: ApiSuccessResponse<DemoSession[]> = ok(await listDemoSessions(limit));
  res.set('Cache-Control', 'no-store').json(body);
});

/** Transcript so far (prospect or invited expert, `Authorization: Bearer <joinKey>`); live lines arrive over the WebSocket. */
demoSessionRoutes.get('/:id/messages', async (req, res) => {
  const { id } = validate(sessionIdParamsSchema, req.params);
  await authorizeSessionParticipant(id, bearerToken(req), ['PROSPECT', 'HUMAN']);
  const body: ApiSuccessResponse<ConversationMessage[]> = ok(await getTranscript(id));
  res.set('Cache-Control', 'no-store').json(body);
});

demoSessionRoutes.get('/:id', async (req, res) => {
  const { id } = validate(sessionIdParamsSchema, req.params);
  const access = await authorizeSessionAccess(req, id, { join: ['PROSPECT', 'HUMAN'], staff: ['ADMIN', 'SUPPORT'] });
  const session = await getDemoSession(id);
  // Link holders don't need to know which team member is assigned.
  const body: ApiSuccessResponse<DemoSession> = ok(access.kind === 'join' ? { ...session, assignedTeamMemberId: null } : session);
  res.json(body);
});

demoSessionRoutes.post('/:id/join', async (req, res) => {
  const { id } = validate(sessionIdParamsSchema, req.params);
  const { joinKey } = validate(joinKeySchema, req.body);
  const body: ApiSuccessResponse<JoinDemoSessionResponse> = ok(await joinDemoSession(id, joinKey));
  res.set('Cache-Control', 'no-store').json(body);
});

demoSessionRoutes.post('/:id/start', async (req, res) => {
  const { id } = validate(sessionIdParamsSchema, req.params);
  const { joinKey } = validate(joinKeySchema, req.body);
  const body: ApiSuccessResponse<DemoSession> = ok(await startDemoSession(id, joinKey));
  res.json(body);
});

demoSessionRoutes.post('/:id/end', async (req, res) => {
  const { id } = validate(sessionIdParamsSchema, req.params);
  const { joinKey } = validate(joinKeySchema, req.body);
  const body: ApiSuccessResponse<DemoSession> = ok(await endDemoSession(id, joinKey), 'Demo ended.');
  res.json(body);
});
