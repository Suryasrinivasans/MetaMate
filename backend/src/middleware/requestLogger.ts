import type { RequestHandler } from 'express';
import { logger } from '../utils/logger.js';

/**
 * Logs one line per completed request: method, path, status and duration.
 * Deliberately never logs query strings, headers (Authorization, cookies),
 * or request bodies, since those can carry tokens, passwords or join keys.
 */
export const requestLogger: RequestHandler = (req, res, next) => {
  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Math.round(Number(process.hrtime.bigint() - startedAt) / 1_000_000);
    const path = req.originalUrl.split('?')[0];
    const context = { method: req.method, path, status: res.statusCode, durationMs };

    if (res.statusCode >= 500) logger.error('HTTP request', context);
    else if (res.statusCode >= 400) logger.warn('HTTP request', context);
    else logger.info('HTTP request', context);
  });

  next();
};
