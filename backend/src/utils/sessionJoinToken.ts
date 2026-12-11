import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { PARTICIPANT_ROLES, type ParticipantRole } from '@metamate/shared';
import { environment } from '../config/environment.js';
import { AppError } from '../middleware/errorHandler.js';
import { logger } from './logger.js';

/**
 * Demo-session join keys: short-lived, HMAC-SHA256-signed grants (no DB storage).
 *
 *   mmj1.<base64url(JSON payload)>.<base64url(HMAC-SHA256(secret, "mmj1.<payload>"))>
 *
 * The payload binds the session, the participant role and the participant subject
 * (prospect id or team-member id) plus an expiry. The role comes ONLY from the signed
 * payload, never from a request body, so a prospect cannot ask for HUMAN or AGENT access.
 * Join keys are bearer secrets: never log them or put them in URLs sent to third parties.
 */
const VERSION = 'mmj1';
const MAX_KEY_LENGTH = 2048;

export interface JoinGrant {
  sessionId: string;
  role: ParticipantRole;
  /** Prospect id (PROSPECT) or team-member id (HUMAN). */
  subject: string;
  /** Display name for the LiveKit participant. */
  name: string;
  /** Unix seconds */
  expiresAt: number;
}

interface Payload {
  sid: string;
  role: ParticipantRole;
  sub: string;
  name: string;
  exp: number;
}

let ephemeralSecret: Buffer | null = null;
function secret(): Buffer {
  if (environment.sessionJoinSecret) return Buffer.from(environment.sessionJoinSecret, 'utf8');
  if (environment.isProduction) {
    throw new AppError(503, 'SESSION_JOIN_UNAVAILABLE', 'Demo sessions are not configured on this server yet.');
  }
  if (!ephemeralSecret) {
    ephemeralSecret = randomBytes(32);
    logger.warn('SESSION_JOIN_SECRET is not set: using a temporary secret; join keys stop working when the backend restarts');
  }
  return ephemeralSecret;
}

/** Fails fast (503) before any work is done if join keys cannot be issued. */
export function assertJoinKeysAvailable(): void {
  secret();
}

function sign(data: string): Buffer {
  return createHmac('sha256', secret()).update(data).digest();
}

/** HMAC-SHA256 with the join secret. Shared with staff tokens (utils/staffToken.ts), which use their own prefix. */
export function signWithJoinSecret(data: string): Buffer {
  return sign(data);
}

export function signJoinGrant(grant: Omit<JoinGrant, 'expiresAt'>, ttlSeconds: number): string {
  const payload: Payload = {
    sid: grant.sessionId,
    role: grant.role,
    sub: grant.subject,
    name: grant.name,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = `${VERSION}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  return `${body}.${sign(body).toString('base64url')}`;
}

/** Returns the grant, or null when the key is malformed, tampered with or expired. */
export function verifyJoinGrant(joinKey: string, nowMs = Date.now()): JoinGrant | null {
  if (joinKey.length > MAX_KEY_LENGTH) return null;
  const parts = joinKey.split('.');
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  const [version, encodedPayload, encodedSignature] = parts as [string, string, string];

  const expected = sign(`${version}.${encodedPayload}`);
  const actual = Buffer.from(encodedSignature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  let payload: Partial<Payload>;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<Payload>;
  } catch {
    return null;
  }
  if (
    typeof payload.sid !== 'string' ||
    typeof payload.sub !== 'string' ||
    typeof payload.name !== 'string' ||
    typeof payload.exp !== 'number' ||
    !PARTICIPANT_ROLES.includes(payload.role as ParticipantRole)
  ) {
    return null;
  }
  if (payload.exp * 1000 <= nowMs) return null;
  return { sessionId: payload.sid, role: payload.role as ParticipantRole, subject: payload.sub, name: payload.name, expiresAt: payload.exp };
}
