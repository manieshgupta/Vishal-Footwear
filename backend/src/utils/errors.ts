import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ApiErrorCode } from '../../../shared/types';

/**
 * Standardized domain error thrown by services, repositories, and middleware.
 * Caught centrally in the Hono global error handler to return typed ApiErrorResponse JSON.
 */
export class AppError extends Error {
  public readonly status: ContentfulStatusCode;
  public readonly code: ApiErrorCode;
  public readonly details?: Record<string, string[]>;

  constructor(
    status: ContentfulStatusCode,
    code: ApiErrorCode,
    message: string,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function validationError(
  message: string,
  details?: Record<string, string[]>,
): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, details);
}

export function unauthorizedError(message = 'Authentication required'): AppError {
  return new AppError(401, 'UNAUTHORIZED', message);
}

export function forbiddenError(message = 'Access denied'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

export function notFoundError(message = 'Resource not found'): AppError {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflictError(message: string): AppError {
  return new AppError(409, 'CONFLICT', message);
}

export function rateLimitedError(message = 'Too many attempts. Please try again later.'): AppError {
  return new AppError(429, 'RATE_LIMITED', message);
}
