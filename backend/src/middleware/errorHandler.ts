import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ApiErrorCode, ApiErrorResponse } from '@metamate/shared';
import { logger } from '../utils/logger.js';

/** Machine-readable error codes; the list lives in @metamate/shared so the frontend can use it too. */
export type ErrorCode = ApiErrorCode;

/**
 * Throw this from routes/services to return a specific status and error code.
 * Its message is sent to the client, so keep it user-safe (no secrets, hosts or SQL).
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

function sendError(res: Parameters<RequestHandler>[1], status: number, code: ErrorCode, message: string): void {
  const body: ApiErrorResponse = { success: false, error: { code, message } };
  res.status(status).json(body);
}

export const notFoundHandler: RequestHandler = (req, res) => {
  sendError(res, 404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`);
};

/** Shape of errors raised by Express's body parser (http-errors). */
interface HttpParserError {
  status: number;
  type?: string;
}

function isClientHttpError(err: unknown): err is HttpParserError {
  if (typeof err !== 'object' || err === null || !('status' in err)) return false;
  const status = (err as { status: unknown }).status;
  return typeof status === 'number' && status >= 400 && status < 500;
}

/**
 * Converts any thrown or rejected error into the standard error response.
 * Express 5 forwards rejected promises from async handlers here automatically.
 * Never sends stack traces or internal error messages to the client.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // Response already started: let Express close the connection.
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message);
    return;
  }

  // Errors from express.json(): malformed JSON, oversized body, bad charset, etc.
  if (isClientHttpError(err)) {
    if (err.type === 'entity.parse.failed') {
      sendError(res, 400, 'INVALID_JSON', 'Request body is not valid JSON.');
    } else if (err.type === 'entity.too.large') {
      sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
    } else {
      sendError(res, err.status, 'BAD_REQUEST', 'The request could not be processed.');
    }
    return;
  }

  logger.error('Unhandled error', {
    method: req.method,
    path: req.path,
    error: err instanceof Error ? err.message : String(err),
  });
  sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
};
