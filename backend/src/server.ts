import { createServer } from 'node:http';
import { environment } from './config/environment.js';
import { createApp } from './app.js';
import { closeDatabase } from './storage/database.js';
import { logger } from './utils/logger.js';

const app = createApp();

// A plain HTTP server is created explicitly so the session WebSocket server
// can be attached to it later on the same port.
const server = createServer(app);

server.listen(environment.port, () => {
  logger.info('MetaMate backend listening', {
    port: environment.port,
    environment: environment.nodeEnv,
    allowedOrigins: environment.allowedOrigins,
  });
});

function shutdown(signal: string): void {
  logger.info('Shutting down', { signal });
  server.close(() => {
    closeDatabase()
      .catch((error: unknown) =>
        logger.error('Error closing database pool', {
          error: error instanceof Error ? error.message : String(error),
        }),
      )
      .finally(() => process.exit(0));
  });
  // Force exit if connections do not close in time.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
