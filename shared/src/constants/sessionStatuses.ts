/**
 * Demo session lifecycle states.
 *
 * CREATED -> INITIALIZING -> READY -> IN_PROGRESS <-> ESCALATING -> COMPLETED
 * Any state may move to FAILED on an unrecoverable error.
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
