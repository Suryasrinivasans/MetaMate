import type { z } from 'zod';
import { AppError } from './errorHandler.js';

/**
 * Validates untrusted input with a zod schema and returns the typed result, or throws
 * AppError(400, 'VALIDATION_ERROR'). The message names the field and the rule only;
 * zod never echoes the submitted value, so passwords can't leak into responses or logs.
 */
export function validate<TSchema extends z.ZodType>(schema: TSchema, input: unknown): z.output<TSchema> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const message = result.error.issues
    .slice(0, 3)
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ');
  throw new AppError(400, 'VALIDATION_ERROR', message);
}
