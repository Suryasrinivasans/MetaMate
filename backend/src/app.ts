import cors from 'cors';
import express from 'express';
import type { ApiSuccessResponse, HealthStatus } from '@metamate/shared';
import { environment } from './config/environment.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
// Dev B routers
import { analyticsRoutes } from './routes/analyticsRoutes.js';
import { demoRuntimeRoutes } from './routes/demoRuntimeRoutes.js';
import { escalationRoutes } from './routes/escalationRoutes.js';
import { isDatabaseReachable } from './storage/database.js';

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({ origin: environment.allowedOrigins }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req, res) => {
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

  // Feature routers are mounted here, e.g.:
  // app.use('/api/demo-sessions', demoSessionRoutes);

  app.use('/api', demoRuntimeRoutes);
  app.use('/api', escalationRoutes);
  app.use('/api', analyticsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
