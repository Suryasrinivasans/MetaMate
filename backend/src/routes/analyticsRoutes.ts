import { Router, type Request } from 'express';
import { z } from 'zod';
import type { AnalyticsOverview, ApiSuccessResponse } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { isOperatorRequest, requireOperator } from '../middleware/operatorAuth.js';
import { getAnalyticsOverview } from '../services/analyticsOverviewService.js';
import { generateAnalytics, getSessionAnalytics } from '../services/analyticsService.js';
import { authorizeSessionParticipant, requireSession } from '../services/demoSessionService.js';
import { bearerToken } from '../utils/authHeader.js';

export const analyticsRoutes = Router();

function sessionId(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError(400, 'INVALID_ID', 'Invalid session id');
  return parsed.data;
}

/** A session's report: the operator, or that session's prospect/expert (join key as Bearer). */
async function authorizeReport(req: Request, id: string): Promise<void> {
  if (isOperatorRequest(req)) await requireSession(id);
  else await authorizeSessionParticipant(id, bearerToken(req), ['PROSPECT', 'HUMAN']);
}

/** Operator overview across demos (recorded facts only). */
analyticsRoutes.get('/analytics/overview', requireOperator, async (_req, res) => {
  const body: ApiSuccessResponse<AnalyticsOverview> = { success: true, data: await getAnalyticsOverview() };
  res.set('Cache-Control', 'no-store').json(body);
});

// /demo-sessions matches the rest of the session API; /sessions is kept for existing callers.
for (const prefix of ['/demo-sessions', '/sessions']) {
  analyticsRoutes.get(`${prefix}/:sessionId/analytics`, async (req, res) => {
    await authorizeReport(req, sessionId(req.params.sessionId));
    const report = await getSessionAnalytics(sessionId(req.params.sessionId));
    if (!report) throw new AppError(404, 'ANALYTICS_NOT_READY', 'Analytics have not been generated yet');
    const body: ApiSuccessResponse<typeof report> = { success: true, data: report };
    res.json(body);
  });

  analyticsRoutes.post(`${prefix}/:sessionId/analytics/generate`, requireOperator, async (req, res) => {
    const report = await generateAnalytics(sessionId(req.params.sessionId));
    res.json({ success: true, data: report } satisfies ApiSuccessResponse<typeof report>);
  });
}
