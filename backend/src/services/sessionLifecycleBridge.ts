import { logger } from '../utils/logger.js';
import { generateAnalytics } from './analyticsService.js';
import { applyRequestedStatus, onDemoSessionEnded, onDemoSessionStarted } from './demoSessionService.js';
import { endDemo, startDemo } from './demoOrchestratorService.js';
import { emitLifecycle, setStatusHandler } from './sessionHooks.js';

/**
 * Connects Dev A's session lifecycle with Dev B's agent runtime, using the seams both sides expose.
 *
 *  1. Status: Dev B's orchestrator writes status through sessionHooks.setStatus. Routing that to
 *     demoSessionService.applyRequestedStatus keeps one owner and one state machine for the column.
 *  2. Start: the prospect's Start Demo (POST /api/demo-sessions/:id/start) validates READY -> IN_PROGRESS,
 *     then Dev B's startDemo runs in the background: cloud browser + login, agent joins the room,
 *     publishes the product screen and greets by voice. Its own status writes are no-ops or valid
 *     transitions under (1); on failure it marks the session FAILED (which closes the room).
 *  3. End: when a demo ends through Dev A's API (POST /api/demo-sessions/:id/end, or
 *     completeDemoSession / failDemoSession), Dev B's endDemo releases the cloud browser, screen share
 *     and agent. Its status write is then a no-op, so analytics is started here, once.
 *     When Dev B's endDemo is the initiator, its status write goes through (1) and no end handler
 *     runs, so nothing happens twice.
 */
let registered = false;

export function registerSessionLifecycleBridge(): void {
  if (registered) return;
  registered = true;

  setStatusHandler(applyRequestedStatus);

  onDemoSessionStarted(async (session) => {
    await startDemo(session.id);
  });

  onDemoSessionEnded(async (session) => {
    await endDemo(session.id);
    // endDemo returns early for COMPLETED sessions (no event, no analytics); for FAILED it does both itself.
    if (session.status === 'COMPLETED') {
      await emitLifecycle(session.id, 'session:ended');
      // Best-effort and slow (LLM): never hold up the end request.
      generateAnalytics(session.id).catch((error: unknown) =>
        logger.warn('Analytics generation failed', { sessionId: session.id, error: error instanceof Error ? error.message : String(error) }),
      );
    }
  });
}
