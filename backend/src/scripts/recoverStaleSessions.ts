/**
 * Admin recovery for sessions whose runtime was lost (e.g. the backend restarted mid-call).
 *
 *   npx tsx src/scripts/recoverStaleSessions.ts            dry run: report only (default)
 *   npx tsx src/scripts/recoverStaleSessions.ts --apply    mark stale sessions FAILED (RUNTIME_LOST)
 *
 * A session is stale only if it is not terminal, has not changed for 30 min, AND its LiveKit room is
 * missing or empty (the agent is a room participant, so an empty room means nothing is running).
 * --apply uses Dev A's failDemoSession (existing status, closes the room, deletes nothing). Analytics
 * for it are generated on the next GET /api/demo-sessions/:id/analytics.
 * Run it while no demo is being started. Products stuck in LEARNING are only reported.
 */
import { listParticipantIdentities, roomExists } from '../integrations/livekitClient.js';
import { failDemoSession } from '../services/demoSessionService.js';
import { STALE_AFTER_MS, checkStale } from '../services/staleSessionCheck.js';
import { closeDatabase } from '../storage/database.js';
import { listNonTerminalSessionsOlderThan, listProductsLearning } from '../storage/staleSessionStore.js';

const apply = process.argv.includes('--apply');
const now = new Date();

try {
  const candidates = await listNonTerminalSessionsOlderThan(new Date(now.getTime() - STALE_AFTER_MS));
  console.log(`${candidates.length} non-terminal session(s) unchanged for 30+ min${apply ? '' : ' (dry run)'}`);
  for (const session of candidates) {
    const exists = await roomExists(session.roomName);
    const participants = exists ? await listParticipantIdentities(session.roomName) : [];
    const verdict = checkStale(session, { exists, participants }, now);
    const line = `${session.id}  ${session.status}  updated ${session.updatedAt.toISOString()}  room ${exists ? `${participants.length} participant(s)` : 'missing'}`;
    if (!verdict.stale) {
      console.log(`  keep    ${line}  (${verdict.reason})`);
      continue;
    }
    if (!apply) {
      console.log(`  stale   ${line}  (${verdict.reason}); --apply would mark it FAILED`);
      continue;
    }
    const ended = await failDemoSession(session.id, 'RUNTIME_LOST');
    console.log(`  failed  ${line}  -> ${ended.status}`);
  }

  const learning = await listProductsLearning();
  for (const product of learning) {
    console.log(`product ${product.id} is LEARNING (updated ${product.updatedAt.toISOString()}); if no learn is running, retry POST /api/products/${product.id}/learn with {"force":true}`);
  }
} finally {
  await closeDatabase();
}
