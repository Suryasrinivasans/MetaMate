import { Router } from 'express';
import { z } from 'zod';
import type { ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { generateAnalytics, getSessionAnalytics } from '../services/analyticsService.js';

export const analyticsRoutes = Router();

function sessionId(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid session id');
  return parsed.data;
}

// /demo-sessions matches the rest of the session API; /sessions is kept for existing callers.
for (const prefix of ['/demo-sessions', '/sessions']) {
  analyticsRoutes.get(`${prefix}/:sessionId/analytics`, async (req, res) => {
    const report = await getSessionAnalytics(sessionId(req.params.sessionId));
    if (!report) throw new AppError(404, 'ANALYTICS_NOT_READY', 'Analytics have not been generated yet');
    const body: ApiSuccessResponse<typeof report> = { success: true, data: report };
    res.json(body);
  });

  analyticsRoutes.post(`${prefix}/:sessionId/analytics/generate`, async (req, res) => {
    const report = await generateAnalytics(sessionId(req.params.sessionId));
    res.json({ success: true, data: report } satisfies ApiSuccessResponse<typeof report>);
  });
}
