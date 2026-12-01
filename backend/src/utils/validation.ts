import type { Context } from 'hono';
import { ZodError, type ZodType } from 'zod';
import { validationError } from './errors';
import type { AppBindings } from '../types/env';

/**
 * Converts a ZodError into a field-keyed map of readable validation messages.
 */
export function formatZodError(err: ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    if (!details[key]) {
      details[key] = [];
    }
    details[key].push(issue.message);
  }
  return details;
}

/**
 * Parses and validates a JSON request body against a Zod schema.
 * Throws a standardized 400 VALIDATION_ERROR on malformed JSON or schema failure.
 */
export async function parseJsonBody<T>(
  c: Context<AppBindings>,
  schema: ZodType<T>,
): Promise<T> {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw validationError('Request body must be valid JSON.');
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    throw validationError(
      'One or more fields failed validation.',
      formatZodError(parsed.error),
    );
  }

  return parsed.data;
}

/**
 * Validates URL query parameters against a Zod schema.
 */
export function parseQuery<T>(
  c: Context<AppBindings>,
  schema: ZodType<T>,
): T {
  const rawQuery = c.req.query();
  const parsed = schema.safeParse(rawQuery);
  if (!parsed.success) {
    throw validationError(
      'Invalid query parameters.',
      formatZodError(parsed.error),
    );
  }
  return parsed.data;
}
