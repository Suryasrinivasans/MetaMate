import { Router } from 'express';
import { z } from 'zod';
import type { ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { authorizeSessionAccess, requireStaff } from '../middleware/auth.js';
import { generateAnalytics, getSessionAnalytics } from '../services/analyticsService.js';
import { getCallReport, getOverview } from '../services/reportService.js';

export const analyticsRoutes = Router();

function sessionId(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid session id');
  return parsed.data;
}

// /demo-sessions matches the rest of the session API; /sessions is kept for existing callers.
for (const prefix of ['/demo-sessions', '/sessions']) {
  analyticsRoutes.get(`${prefix}/:sessionId/analytics`, async (req, res) => {
    const id = sessionId(req.params.sessionId);
    // Admin, or a Support member who took part in this call.
    await authorizeSessionAccess(req, id, { staff: ['ADMIN', 'SUPPORT'] });
    const report = await getSessionAnalytics(id);
    if (!report) throw new AppError(404, 'ANALYTICS_NOT_READY', 'Analytics have not been generated yet');
    const body: ApiSuccessResponse<typeof report> = { success: true, data: report };
    res.json(body);
  });

  analyticsRoutes.post(`${prefix}/:sessionId/analytics/generate`, requireStaff('ADMIN'), async (req, res) => {
    const report = await generateAnalytics(sessionId(req.params.sessionId));
    res.json({ success: true, data: report } satisfies ApiSuccessResponse<typeof report>);
  });
}

/** Admin dashboard aggregate. */
analyticsRoutes.get('/analytics/overview', requireStaff('ADMIN'), async (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ success: true, data: await getOverview() });
});

/** Call detail: Admin, or Support who took part (standby, assignee or escalation assignee). Join keys are not accepted. */
analyticsRoutes.get('/demo-sessions/:sessionId/report', async (req, res) => {
  const id = sessionId(req.params.sessionId);
  await authorizeSessionAccess(req, id, { staff: ['ADMIN', 'SUPPORT'] });
  res.set('Cache-Control', 'no-store').json({ success: true, data: await getCallReport(id) });
});
