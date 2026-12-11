/**
 * Decides whether a non-terminal session has lost its runtime (e.g. the backend restarted mid-call).
 * Runtime state (agent, browser, handoff timers) lives in the backend process, and the agent is a
 * participant in the session's LiveKit room, so an empty or missing room means nothing is running.
 * Age alone never makes a session stale.
 */
export const STALE_AFTER_MS = 30 * 60 * 1000;

export type StaleVerdict =
  | { stale: false; reason: 'RECENT' | 'PARTICIPANTS_PRESENT' }
  | { stale: true; reason: 'ROOM_MISSING' | 'ROOM_EMPTY' };

export function checkStale(
  session: { updatedAt: Date },
  room: { exists: boolean; participants: string[] },
  now: Date,
  staleAfterMs = STALE_AFTER_MS,
): StaleVerdict {
  if (now.getTime() - session.updatedAt.getTime() < staleAfterMs) return { stale: false, reason: 'RECENT' };
  if (!room.exists) return { stale: true, reason: 'ROOM_MISSING' };
  if (room.participants.length > 0) return { stale: false, reason: 'PARTICIPANTS_PRESENT' };
  return { stale: true, reason: 'ROOM_EMPTY' };
}
