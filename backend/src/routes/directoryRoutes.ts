import { Router } from 'express';
import { z } from 'zod';
import { AVAILABILITY_STATUSES, TEAM_MEMBER_ROLES } from '@metamate/shared';
import type { ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { currentStaff, requireStaff } from '../middleware/auth.js';
import { validate } from '../middleware/validateRequest.js';
import {
  addClient,
  addTeamMember,
  editTeamMember,
  getMe,
  getMyHandoffs,
  getTeam,
  listClients,
  listDemos,
  removeTeamMember,
  setMyAvailability,
} from '../services/directoryService.js';

/**
 * Staff directory routes (mounted at /api).
 *  - Team: both roles read; only Admin writes.
 *  - /me/*: the caller's own record, identified by the signed token (never by a request field).
 *  - Clients: Admin only. Demo list: Admin all, Support only demos they take part in.
 */
export const directoryRoutes = Router();

const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });
const idParam = (value: unknown): string => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid id');
  return parsed.data;
};
const email = z.string().trim().max(320).pipe(z.email({ error: 'must be a valid email address' }));
const name = z.string().trim().min(1, 'is required').max(200);
const optionalText = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((v) => (v ? v : undefined));

const createMemberSchema = z.strictObject({
  name,
  email,
  role: z.enum(TEAM_MEMBER_ROLES),
  availabilityStatus: z.enum(AVAILABILITY_STATUSES).optional(),
});
const updateMemberSchema = z
  .strictObject({
    name: name.optional(),
    email: email.optional(),
    role: z.enum(TEAM_MEMBER_ROLES).optional(),
    availabilityStatus: z.enum(AVAILABILITY_STATUSES).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });
const availabilitySchema = z.strictObject({ availabilityStatus: z.enum(AVAILABILITY_STATUSES) });
const clientSchema = z.strictObject({ name, email, company: optionalText, jobTitle: optionalText });

// ---------- Team ----------
directoryRoutes.get('/team-members', requireStaff('ADMIN', 'SUPPORT'), async (_req, res) => {
  res.json(ok(await getTeam()));
});
directoryRoutes.post('/team-members', requireStaff('ADMIN'), async (req, res) => {
  res.status(201).json(ok(await addTeamMember(validate(createMemberSchema, req.body))));
});
directoryRoutes.patch('/team-members/:id', requireStaff('ADMIN'), async (req, res) => {
  res.json(ok(await editTeamMember(idParam(req.params.id), validate(updateMemberSchema, req.body))));
});
directoryRoutes.delete('/team-members/:id', requireStaff('ADMIN'), async (req, res) => {
  await removeTeamMember(idParam(req.params.id));
  res.json(ok({ deleted: true }));
});

// ---------- Me ----------
directoryRoutes.get('/me', requireStaff('ADMIN', 'SUPPORT'), async (_req, res) => {
  res.json(ok(await getMe(currentStaff(res))));
});
directoryRoutes.patch('/me/availability', requireStaff('SUPPORT'), async (req, res) => {
  const { availabilityStatus } = validate(availabilitySchema, req.body);
  res.json(ok(await setMyAvailability(currentStaff(res), availabilityStatus)));
});
directoryRoutes.get('/me/handoffs', requireStaff('SUPPORT'), async (_req, res) => {
  res.set('Cache-Control', 'no-store').json(ok(await getMyHandoffs(currentStaff(res))));
});

// ---------- Demos and clients ----------
directoryRoutes.get('/demo-sessions', requireStaff('ADMIN', 'SUPPORT'), async (_req, res) => {
  res.json(ok(await listDemos(currentStaff(res))));
});
directoryRoutes.get('/clients', requireStaff('ADMIN'), async (_req, res) => {
  res.json(ok(await listClients()));
});
directoryRoutes.post('/clients', requireStaff('ADMIN'), async (req, res) => {
  res.status(201).json(ok(await addClient(validate(clientSchema, req.body))));
});
