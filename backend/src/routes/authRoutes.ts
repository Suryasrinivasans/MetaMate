import { Router } from 'express';
import { z } from 'zod';
import type { ApiSuccessResponse, StaffLoginResponse, StaffUser } from '@metamate/shared';
import { validate } from '../middleware/validateRequest.js';
import { currentStaff, requireStaff } from '../middleware/auth.js';
import { loginStaff, toStaffUser } from '../services/staffAuth.js';

/** Staff sign-in (Admin / Support). Prospects never sign in. */
export const authRoutes = Router();

const loginSchema = z.strictObject({
  email: z.string().trim().max(320).pipe(z.email({ error: 'must be a valid email address' })),
  accessCode: z.string().min(1, 'is required').max(200),
});

authRoutes.post('/login', async (req, res) => {
  const { email, accessCode } = validate(loginSchema, req.body);
  const body: ApiSuccessResponse<StaffLoginResponse> = { success: true, data: await loginStaff(email, accessCode) };
  res.set('Cache-Control', 'no-store').json(body);
});

authRoutes.get('/me', requireStaff('ADMIN', 'SUPPORT'), (_req, res) => {
  const body: ApiSuccessResponse<StaffUser> = { success: true, data: toStaffUser(currentStaff(res)) };
  res.json(body);
});
