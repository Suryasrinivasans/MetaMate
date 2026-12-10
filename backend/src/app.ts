import cors from 'cors';
import express from 'express';
import { environment } from './config/environment.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
// Dev B routers
import { analyticsRoutes } from './routes/analyticsRoutes.js';
import { demoRuntimeRoutes } from './routes/demoRuntimeRoutes.js';
import { escalationRoutes } from './routes/escalationRoutes.js';
import { productKnowledgeRoutes } from './routes/productKnowledgeRoutes.js';
import { requestLogger } from './middleware/requestLogger.js';
import { healthRoutes } from './routes/healthRoutes.js';
import { productRoutes } from './routes/productRoutes.js';

/**
 * Builds the Express app without starting a listener (see server.ts).
 * Shared file: route mounts change only in a phase kickoff commit (docs/DEVELOPMENT_PLAN.md).
 */
export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');

  // 1. General middleware (runs before every route)
  app.use(requestLogger);
  app.use(
    cors({
      // Only configured frontend origins; others get no Access-Control-Allow-Origin header.
      origin: [...environment.allowedOrigins],
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: false,
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  // 2. Routes (all under /api)
  app.use('/api', healthRoutes);
  app.use('/api/products', productRoutes);
  // Feature routers are mounted here in phase kickoff commits, e.g.:
  // app.use('/api/demo-sessions', demoSessionRoutes);

  app.use('/api/products/:productId/knowledge', productKnowledgeRoutes);
  // Dev B: AI runtime, escalation and analytics routes
  app.use('/api', demoRuntimeRoutes);
  app.use('/api', escalationRoutes);
  app.use('/api', analyticsRoutes);

  // 3. Unknown routes, then the central error handler (must be last)
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
