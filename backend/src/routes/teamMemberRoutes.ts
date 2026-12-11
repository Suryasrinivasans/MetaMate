import { Router } from 'express';
import { z } from 'zod';
import {
  AVAILABILITY_STATUSES,
  TEAM_MEMBER_ROLES,
  type ApiSuccessResponse,
  type CreateTeamMemberRequest,
  type ExpertInvitationLink,
  type TeamMember,
  type UpdateTeamMemberAvailabilityRequest,
} from '@metamate/shared';
import { requireOperator } from '../middleware/operatorAuth.js';
import { validate } from '../middleware/validateRequest.js';
import {
  createTeamMember,
  listExpertInvitationLinks,
  listTeamMembers,
  setTeamMemberAvailability,
} from '../services/teamMemberService.js';

/** Team members (Dev A). Operator-only (see middleware/operatorAuth.ts). */
export const teamMemberRoutes = Router();
teamMemberRoutes.use(requireOperator);

const createSchema = z.strictObject({
  name: z.string().trim().min(1, 'is required').max(200),
  email: z.string().trim().max(320).pipe(z.email({ error: 'must be a valid email address' })),
  role: z.enum(TEAM_MEMBER_ROLES),
  availabilityStatus: z.enum(AVAILABILITY_STATUSES).optional(),
}) satisfies z.ZodType<CreateTeamMemberRequest>;

const availabilitySchema = z.strictObject({
  availabilityStatus: z.enum(AVAILABILITY_STATUSES),
}) satisfies z.ZodType<UpdateTeamMemberAvailabilityRequest>;

const idParamsSchema = z.object({ id: z.uuid({ error: 'Team member id must be a valid UUID' }) });

const ok = <T>(data: T): ApiSuccessResponse<T> => ({ success: true, data });

teamMemberRoutes.get('/', async (_req, res) => {
  const body: ApiSuccessResponse<TeamMember[]> = ok(await listTeamMembers());
  res.set('Cache-Control', 'no-store').json(body);
});

teamMemberRoutes.post('/', async (req, res) => {
  const body: ApiSuccessResponse<TeamMember> = ok(await createTeamMember(validate(createSchema, req.body)));
  res.status(201).json(body);
});

teamMemberRoutes.patch('/:id/availability', async (req, res) => {
  const { id } = validate(idParamsSchema, req.params);
  const { availabilityStatus } = validate(availabilitySchema, req.body);
  const body: ApiSuccessResponse<TeamMember> = ok(await setTeamMemberAvailability(id, availabilityStatus));
  res.json(body);
});

/** Contains join keys (in each link's #fragment): never cache. */
teamMemberRoutes.get('/invitations', async (_req, res) => {
  const body: ApiSuccessResponse<ExpertInvitationLink[]> = ok(await listExpertInvitationLinks());
  res.set('Cache-Control', 'no-store').json(body);
});
