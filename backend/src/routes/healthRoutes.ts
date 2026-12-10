import { Router } from 'express';
import type { ApiSuccessResponse, HealthStatus, ReadinessStatus } from '@metamate/shared';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import { isDatabaseReachable } from '../storage/database.js';

export const healthRoutes = Router();

/**
 * Liveness: always 200 while the process is serving requests.
 * Does not call LiveKit, Hyperbrowser, AI or calendar providers.
 * `database` is informational (bounded check); use /ready to gate on it.
 */
healthRoutes.get('/health', async (_req, res) => {
  const body: ApiSuccessResponse<HealthStatus> = {
    success: true,
    data: {
      status: 'ok',
      service: 'metamate-backend',
      environment: environment.nodeEnv,
      database: (await isDatabaseReachable()) ? 'up' : 'down',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    },
  };
  res.json(body);
});

/** Readiness: 200 when the database answers a read-only query, 503 otherwise. */
healthRoutes.get('/ready', async (_req, res) => {
  if (!(await isDatabaseReachable())) {
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database connection is unavailable');
  }

  const body: ApiSuccessResponse<ReadinessStatus> = {
    success: true,
    data: { status: 'ready', database: 'connected' },
  };
  res.json(body);
});
