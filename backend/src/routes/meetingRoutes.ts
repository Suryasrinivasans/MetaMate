import { Router } from 'express';
import { z } from 'zod';
import type {
  ApiSuccessResponse,
  ConversationMessage,
  DemoLobby,
  HandoffBundle,
  IssuedJoinKey,
  ScheduleDemoRequest,
  ScheduleDemoResponse,
} from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { authorizeSessionAccess, currentStaff, requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validateRequest.js';
import {
  getHandoffForTeammate,
  getLobby,
  getSessionTranscript,
  issueJoinKeyForAssignee,
  saveProspectFeedback,
  scheduleDemo,
} from '../services/meetingService.js';

/**
 * Meeting-page and scheduling endpoints. Link holders send their join key in the JSON body (as the
 * existing session endpoints do); staff send their bearer token. Every route checks the session scope.
 */
export const meetingRoutes = Router();

const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });
const idSchema = z.uuid({ error: 'must be a valid UUID' });
const sessionParam = (value: unknown) => {
  const parsed = idSchema.safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid session id');
  return parsed.data;
};
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

const scheduleSchema = z.strictObject({
  productId: idSchema,
  prospect: z.strictObject({
    name: z.string().trim().min(1, 'is required').max(200),
    email: z.string().trim().max(320).pipe(z.email({ error: 'must be a valid email address' })),
    company: optionalText(200),
    jobTitle: optionalText(200),
  }),
  scheduledFor: z.iso.datetime({ offset: true, error: 'must be an ISO-8601 date-time' }),
  durationMinutes: z.number().int().min(15).max(120).optional(),
  supportTeamMemberId: z.union([idSchema, z.literal('auto'), z.null()]),
  sendInvites: z.boolean().optional(),
}) satisfies z.ZodType<ScheduleDemoRequest>;

const feedbackSchema = z.strictObject({
  joinKey: z.string().min(1).max(2048),
  rating: z.number().int().min(1).max(5).optional(),
  recapEmail: z.string().trim().max(320).pipe(z.email({ error: 'must be a valid email address' })).optional(),
  comment: z.string().trim().max(1000).optional(),
});

meetingRoutes.post('/demo-sessions/schedule', requireStaff('ADMIN'), async (req, res) => {
  const input = validate(scheduleSchema, req.body);
  const body: ApiSuccessResponse<ScheduleDemoResponse> = ok(await scheduleDemo(input));
  res.status(201).set('Cache-Control', 'no-store').json(body);
});

meetingRoutes.post('/demo-sessions/:id/lobby', async (req, res) => {
  const access = await authorizeSessionAccess(req, sessionParam(req.params.id), { join: ['PROSPECT', 'HUMAN'], staff: ['ADMIN'] });
  const body: ApiSuccessResponse<DemoLobby> = ok(await getLobby(access));
  res.set('Cache-Control', 'no-store').json(body);
});

meetingRoutes.post('/demo-sessions/:id/transcript', async (req, res) => {
  const sessionId = sessionParam(req.params.id);
  await authorizeSessionAccess(req, sessionId, { join: ['PROSPECT', 'HUMAN'], staff: ['ADMIN', 'SUPPORT'] });
  const body: ApiSuccessResponse<ConversationMessage[]> = ok(await getSessionTranscript(sessionId));
  res.set('Cache-Control', 'no-store').json(body);
});

meetingRoutes.post('/demo-sessions/:id/handoff', async (req, res) => {
  const sessionId = sessionParam(req.params.id);
  const access = await authorizeSessionAccess(req, sessionId, { join: ['HUMAN'] });
  if (access.kind !== 'join') throw new AppError(403, 'FORBIDDEN', 'Only the invited teammate can open this brief.');
  const body: ApiSuccessResponse<HandoffBundle> = ok(await getHandoffForTeammate(sessionId, access.grant.subject));
  res.set('Cache-Control', 'no-store').json(body);
});

meetingRoutes.post('/demo-sessions/:id/feedback', async (req, res) => {
  const sessionId = sessionParam(req.params.id);
  const { joinKey: _joinKey, ...feedback } = validate(feedbackSchema, req.body);
  await authorizeSessionAccess(req, sessionId, { join: ['PROSPECT'] });
  res.json(ok(await saveProspectFeedback(sessionId, feedback)));
});

/** The signed-in assignee gets their personal join key in-app (same as the emailed invite link). */
meetingRoutes.post('/escalations/:id/join-key', requireStaff('SUPPORT', 'ADMIN'), async (req, res) => {
  const parsed = idSchema.safeParse(req.params.id);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid escalation id');
  const body: ApiSuccessResponse<IssuedJoinKey> = ok(await issueJoinKeyForAssignee(parsed.data, currentStaff(res)));
  res.set('Cache-Control', 'no-store').json(body);
});
