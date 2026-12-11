import { timingSafeEqual } from 'node:crypto';
import { STAFF_ROLES, type StaffRole } from '@metamate/shared';
import { signWithJoinSecret } from './sessionJoinToken.js';

/**
 * Staff bearer tokens (Admin / Support sign-in): HMAC-SHA256-signed, no DB storage.
 *
 *   mms1.<base64url(JSON payload)>.<base64url(HMAC-SHA256(secret, "mms1.<payload>"))>
 *
 * Same secret as join keys but a different prefix, so a join key can never pass as a staff token
 * (or the reverse). The role comes only from the signed payload. Never log these tokens.
 */
const VERSION = 'mms1';
const MAX_TOKEN_LENGTH = 2048;
export const STAFF_TOKEN_TTL_SECONDS = 12 * 60 * 60;

export interface StaffClaims {
  role: StaffRole;
  /** Team member id (SUPPORT always; ADMIN only when the admin is also on the team). */
  teamMemberId: string | null;
  name: string;
  email: string;
  /** Unix seconds */
  expiresAt: number;
}

interface Payload {
  role: StaffRole;
  tm: string | null;
  name: string;
  email: string;
  exp: number;
}

export function signStaffToken(claims: Omit<StaffClaims, 'expiresAt'>, ttlSeconds = STAFF_TOKEN_TTL_SECONDS, nowMs = Date.now()): string {
  const payload: Payload = {
    role: claims.role,
    tm: claims.teamMemberId,
    name: claims.name,
    email: claims.email,
    exp: Math.floor(nowMs / 1000) + ttlSeconds,
  };
  const body = `${VERSION}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  return `${body}.${signWithJoinSecret(body).toString('base64url')}`;
}

export function isStaffTokenShaped(token: string): boolean {
  return token.startsWith(`${VERSION}.`);
}

/** Returns the claims, or null when the token is malformed, tampered with or expired. */
export function verifyStaffToken(token: string, nowMs = Date.now()): StaffClaims | null {
  if (token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  const [version, encodedPayload, encodedSignature] = parts as [string, string, string];

  const expected = signWithJoinSecret(`${version}.${encodedPayload}`);
  const actual = Buffer.from(encodedSignature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  let payload: Partial<Payload>;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as Partial<Payload>;
  } catch {
    return null;
  }
  if (
    !STAFF_ROLES.includes(payload.role as StaffRole) ||
    typeof payload.name !== 'string' ||
    typeof payload.email !== 'string' ||
    typeof payload.exp !== 'number' ||
    !(payload.tm === null || typeof payload.tm === 'string')
  ) {
    return null;
  }
  if (payload.role === 'SUPPORT' && !payload.tm) return null;
  if (payload.exp * 1000 <= nowMs) return null;
  return { role: payload.role as StaffRole, teamMemberId: payload.tm ?? null, name: payload.name, email: payload.email, expiresAt: payload.exp };
}
