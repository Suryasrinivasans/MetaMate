import { createServer } from 'node:http';
import { environment } from './config/environment.js';
import { createApp } from './app.js';
import { closeDatabase, isDatabaseReachable } from './storage/database.js';
import { warmupKokoro } from './integrations/kokoroClient.js';
import { onSessionEvent } from './services/sessionEventBus.js';
import { forwardMeetingEvent } from './services/meetingEvents.js';
import { logger } from './utils/logger.js';
import { startEscalationCleanup } from './services/escalationCleanupService.js';
import { attachSessionWebSocket } from './websocket/sessionWebSocket.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const app = createApp();

// Real-time meeting events also go to each session's LiveKit room as data messages (allowlisted in
// meetingEvents.ts). Subscribed through the event bus so the WebSocket server keeps receiving them too.
onSessionEvent(forwardMeetingEvent);

// A plain HTTP server is created explicitly so the session WebSocket server shares its port.
const server = createServer(app);
const sessionWebSocket = attachSessionWebSocket(server);
const stopEscalationCleanup = startEscalationCleanup();

server.on('error', (error: NodeJS.ErrnoException) => {
  logger.error('HTTP server error', {
    code: error.code,
    port: environment.port,
    error: error.code === 'EADDRINUSE' ? `Port ${environment.port} is already in use` : error.message,
  });
  void shutdown('server-error', 1);
});

// No host argument: listens on all interfaces, which hosted platforms (Render) require.
server.listen(environment.port, () => {
  logger.info('MetaMate backend listening', {
    port: environment.port,
    environment: environment.nodeEnv,
    allowedOrigins: environment.allowedOrigins,
  });

  // Local TTS: load the Kokoro model in the background so the first spoken reply is not slow.
  // Readiness: GET /api/tts/status. Failure is logged and Gemini (if configured) is used instead.
  if (environment.tts.provider === 'kokoro' || environment.tts.fallbackProvider === 'kokoro') {
    void warmupKokoro().catch(() => undefined);
  }

  // Report DB status at startup without blocking it: /api/ready returns 503 until the DB is reachable.
  void isDatabaseReachable().then((reachable) => {
    if (reachable) logger.info('Database connected');
    else logger.warn('Database not reachable at startup; /api/ready will return 503 until it is');
  });
});

let shuttingDown = false;

/**
 * Graceful shutdown: stop accepting connections, let in-flight requests finish
 * (bounded by SHUTDOWN_TIMEOUT_MS), release DB connections, then exit.
 * Runs at most once, however many signals arrive.
 */
async function shutdown(reason: string, exitCode = 0): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutting down', { reason });

  const forceExit = setTimeout(() => {
    logger.error('Shutdown timed out; forcing exit', { timeoutMs: SHUTDOWN_TIMEOUT_MS });
    server.closeAllConnections();
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  // Stop listeners and close WebSockets first: open sockets would otherwise keep server.close() waiting.
  stopEscalationCleanup();
  await sessionWebSocket.close().catch(() => undefined);
  logger.info('Session WebSocket closed');

  await new Promise<void>((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close(() => resolve());
    // Close keep-alive sockets that are not serving a request right now.
    server.closeIdleConnections();
  });
  logger.info('HTTP server closed');

  try {
    await closeDatabase();
    logger.info('Database connections closed');
  } catch (error) {
    logger.error('Error closing database pool', {
      error: error instanceof Error ? error.message : String(error),
    });
    exitCode = 1;
  }

  clearTimeout(forceExit);
  process.exit(exitCode);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    error: reason instanceof Error ? reason.message : String(reason),
  });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.message });
  void shutdown('uncaughtException', 1);
});
