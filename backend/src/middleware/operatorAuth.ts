import type { Request, RequestHandler } from 'express';
import { environment } from '../config/environment.js';
import { bearerToken, secretsEqual } from '../utils/authHeader.js';
import { AppError } from './errorHandler.js';

/**
 * Guards operator-only endpoints (team management, expert invitation links).
 * There are no user accounts yet, so operators authenticate with OPERATOR_API_KEY:
 *  - set: every request needs `Authorization: Bearer <OPERATOR_API_KEY>`;
 *  - unset: allowed in local development only; in production the endpoints are disabled (503).
 */
/**
 * For endpoints that accept either a participant's join key or the operator key (both as Bearer):
 * true for the configured operator key, or for a request with no credentials while the key is unset in
 * local development. Any other Bearer value is left to the join-key check.
 */
export function isOperatorRequest(req: Request): boolean {
  const expected = environment.operatorApiKey;
  const provided = bearerToken(req);
  if (!expected) return !provided && !environment.isProduction;
  return Boolean(provided && secretsEqual(provided, expected));
}

export const requireOperator: RequestHandler = (req, _res, next) => {
  const expected = environment.operatorApiKey;
  if (!expected) {
    if (environment.isProduction) {
      throw new AppError(503, 'OPERATOR_AUTH_NOT_CONFIGURED', 'Team management is not configured on this server.');
    }
    next();
    return;
  }
  const provided = bearerToken(req);
  if (!provided || !secretsEqual(provided, expected)) {
    throw new AppError(401, 'OPERATOR_AUTH_REQUIRED', 'An operator key is required for team management.');
  }
  next();
};
