import { timingSafeEqual, createHash } from 'node:crypto';
import type { StaffLoginResponse, StaffUser } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { findTeamMemberByEmail } from '../storage/teamMemberStore.js';
import { logger } from '../utils/logger.js';
import { assertJoinKeysAvailable } from '../utils/sessionJoinToken.js';
import { signStaffToken, STAFF_TOKEN_TTL_SECONDS, type StaffClaims } from '../utils/staffToken.js';

/**
 * Staff sign-in for the hackathon prototype: email + shared access code (no passwords stored).
 *  - ADMIN: email listed in ADMIN_EMAILS and code === ADMIN_ACCESS_CODE.
 *  - SUPPORT: email of an existing team member and code === STAFF_ACCESS_CODE.
 * Read lazily (never blocks startup). Not production auth: there is no per-user secret or tenant.
 */
interface StaffAuthConfig {
  adminEmails: string[];
  adminCode: string | null;
  staffCode: string | null;
}

function config(): StaffAuthConfig {
  const read = (name: string) => {
    const value = process.env[name]?.trim();
    return value ? value : null;
  };
  return {
    adminEmails: (read('ADMIN_EMAILS') ?? '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
    adminCode: read('ADMIN_ACCESS_CODE'),
    staffCode: read('STAFF_ACCESS_CODE'),
  };
}

export function isStaffLoginConfigured(): boolean {
  const c = config();
  return Boolean((c.adminCode && c.adminEmails.length > 0) || c.staffCode);
}

/** Constant-time comparison on fixed-length digests (no length leak). */
function codeMatches(given: string, expected: string | null): boolean {
  if (!expected) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const INVALID = () => new AppError(401, 'INVALID_CREDENTIALS', 'That email and access code do not match.');

export function toStaffUser(claims: StaffClaims): StaffUser {
  return { role: claims.role, name: claims.name, email: claims.email, teamMemberId: claims.teamMemberId };
}

export async function loginStaff(emailInput: string, accessCode: string): Promise<StaffLoginResponse> {
  const c = config();
  if (!isStaffLoginConfigured()) {
    throw new AppError(503, 'STAFF_LOGIN_UNAVAILABLE', 'Staff sign-in is not configured on this server yet.');
  }
  assertJoinKeysAvailable();
  const email = emailInput.trim().toLowerCase();
  const member = await findTeamMemberByEmail(email);

  let claims: Omit<StaffClaims, 'expiresAt'> | null = null;
  if (c.adminEmails.includes(email) && codeMatches(accessCode, c.adminCode)) {
    claims = { role: 'ADMIN', teamMemberId: member?.id ?? null, name: member?.name ?? adminName(email), email };
  } else if (member && codeMatches(accessCode, c.staffCode)) {
    claims = { role: 'SUPPORT', teamMemberId: member.id, name: member.name, email: member.email };
  }
  if (!claims) {
    logger.info('Staff sign-in rejected');
    throw INVALID();
  }
  const token = signStaffToken(claims);
  logger.info('Staff signed in', { role: claims.role });
  return {
    token,
    expiresAt: new Date(Date.now() + STAFF_TOKEN_TTL_SECONDS * 1000).toISOString(),
    user: { role: claims.role, name: claims.name, email: claims.email, teamMemberId: claims.teamMemberId },
  };
}

function adminName(email: string): string {
  const local = email.split('@')[0] ?? 'Admin';
  return local.charAt(0).toUpperCase() + local.slice(1);
}
