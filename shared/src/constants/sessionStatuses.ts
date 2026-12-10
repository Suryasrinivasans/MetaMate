/**
 * Demo session lifecycle states (same values as the `session_status` DB enum).
 *
 *   CREATED -> INITIALIZING -> READY -> IN_PROGRESS <-> ESCALATING
 *                                            |
 *                                            v
 *                                        COMPLETED
 *   Any non-terminal state may go to FAILED (unrecoverable error) or to COMPLETED
 *   (ended/cancelled early). COMPLETED and FAILED are terminal.
 *
 * Escalation never ends a session: ESCALATING returns to IN_PROGRESS once the human
 * joins (or nobody is available). A cancelled session is COMPLETED with startedAt = null.
 */
export const SESSION_STATUSES = [
  'CREATED',
  'INITIALIZING',
  'READY',
  'IN_PROGRESS',
  'ESCALATING',
  'COMPLETED',
  'FAILED',
] as const;

export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** Allowed next states. The backend must reject any other transition. */
export const SESSION_STATUS_TRANSITIONS: Readonly<Record<SessionStatus, readonly SessionStatus[]>> = {
  CREATED: ['INITIALIZING', 'COMPLETED', 'FAILED'],
  INITIALIZING: ['READY', 'COMPLETED', 'FAILED'],
  READY: ['IN_PROGRESS', 'COMPLETED', 'FAILED'],
  IN_PROGRESS: ['ESCALATING', 'COMPLETED', 'FAILED'],
  ESCALATING: ['IN_PROGRESS', 'COMPLETED', 'FAILED'],
  COMPLETED: [],
  FAILED: [],
};

export function canTransitionSessionStatus(from: SessionStatus, to: SessionStatus): boolean {
  return SESSION_STATUS_TRANSITIONS[from].includes(to);
}

export function isTerminalSessionStatus(status: SessionStatus): boolean {
  return SESSION_STATUS_TRANSITIONS[status].length === 0;
}
