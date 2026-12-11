import type { Request, RequestHandler } from 'express';
import { environment } from '../config/environment.js';
import { bearerToken, secretsEqual } from '../utils/authHeader.js';
import { isStaffTokenShaped, verifyStaffToken } from '../utils/staffToken.js';
import { AppError } from './errorHandler.js';

/**
 * "Operator" = whoever runs the demo console. Accepted credentials, both as `Authorization: Bearer`:
 *  - a signed-in Admin's staff token (mms1.*, from POST /api/auth/login), which is what the web app sends;
 *  - the configured OPERATOR_API_KEY, for CLIs and scripts.
 * There is no anonymous fallback: without a credential the request is rejected in every environment.
 */
export function isOperatorRequest(req: Request): boolean {
  const provided = bearerToken(req);
  if (!provided) return false;
  if (isStaffTokenShaped(provided)) return verifyStaffToken(provided)?.role === 'ADMIN';
  const expected = environment.operatorApiKey;
  return Boolean(expected && secretsEqual(provided, expected));
}

export const requireOperator: RequestHandler = (req, _res, next) => {
  if (!isOperatorRequest(req)) {
    const provided = bearerToken(req);
    // A signed-in Support member is known but not allowed: 403, like requireStaff('ADMIN').
    if (provided && isStaffTokenShaped(provided) && verifyStaffToken(provided)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
    }
    throw new AppError(401, 'OPERATOR_AUTH_REQUIRED', 'An Admin sign-in or operator key is required.');
  }
  next();
};
