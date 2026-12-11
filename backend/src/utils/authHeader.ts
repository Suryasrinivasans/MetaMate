import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

/**
 * Reads `Authorization: Bearer <token>`. Used for join keys on escalation endpoints (so GETs need no
 * body and nothing secret goes in a URL) and for the operator key. Never log the returned value.
 */
export function bearerToken(req: Request): string | null {
  const header = req.get('authorization');
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match?.[1] ?? null;
}

/** Constant-time string comparison for secrets. */
export function secretsEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
