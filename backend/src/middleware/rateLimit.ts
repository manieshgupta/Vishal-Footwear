import type { MiddlewareHandler } from 'hono';
import { AdminAuthRepository } from '../repositories/adminAuthRepository';
import type { AppBindings } from '../types/env';
import { rateLimitedError } from '../utils/errors';

export interface RateLimitOptions {
  /** Namespace prefix for the D1 rate_key (e.g. 'login_ip', 'setup_ip') */
  keyPrefix: string;
  /** Maximum attempts allowed per sliding/fixed window before lockout */
  maxAttempts: number;
  /** Window duration in seconds */
  windowSeconds: number;
  /** Lockout duration in seconds once maxAttempts is exceeded */
  lockoutSeconds: number;
}

/**
 * Resolves the caller's IP address in Cloudflare Workers (with local dev fallback).
 */
export function getClientIp(headers: Headers): string {
  const cfIp = headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim().length > 0) {
    return cfIp.trim();
  }
  const forwarded = headers.get('X-Forwarded-For');
  if (forwarded && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return '127.0.0.1';
}

/**
 * Checks whether a rate key is currently locked out and increments attempt counters on failure.
 */
export async function checkAndIncrementRateLimit(
  repo: AdminAuthRepository,
  rateKey: string,
  options: Omit<RateLimitOptions, 'keyPrefix'>,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const nowMs = Date.now();
  const existing = await repo.getRateLimit(rateKey);

  if (existing?.locked_until) {
    const lockedUntilMs = Date.parse(existing.locked_until);
    if (!Number.isNaN(lockedUntilMs) && lockedUntilMs > nowMs) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
      };
    }
  }

  const windowStartMs = existing ? Date.parse(existing.window_start) : 0;
  const windowExpired =
    !existing ||
    Number.isNaN(windowStartMs) ||
    nowMs - windowStartMs >= options.windowSeconds * 1000;

  const nextAttempts = windowExpired ? 1 : existing.attempts + 1;
  const nextWindowStart = windowExpired
    ? new Date(nowMs).toISOString()
    : existing.window_start;

  const exceeded = nextAttempts > options.maxAttempts;
  const lockedUntil = exceeded
    ? new Date(nowMs + options.lockoutSeconds * 1000).toISOString()
    : null;

  await repo.upsertRateLimit({
    rateKey,
    attempts: nextAttempts,
    windowStart: nextWindowStart,
    lockedUntil,
  });

  if (exceeded) {
    return {
      allowed: false,
      retryAfterSeconds: options.lockoutSeconds,
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Hono middleware enforcing D1-persisted rate limiting per client IP on sensitive endpoints
 * such as `/api/v1/auth/login` and `/api/v1/auth/setup-owner`.
 */
export function rateLimitByIp(
  options: RateLimitOptions,
): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const repo = new AdminAuthRepository(c.env.DB);
    const clientIp = getClientIp(c.req.raw.headers);
    const rateKey = `${options.keyPrefix}:${clientIp}`;

    const verdict = await checkAndIncrementRateLimit(repo, rateKey, options);
    if (!verdict.allowed) {
      c.header('Retry-After', String(verdict.retryAfterSeconds));
      throw rateLimitedError(
        `Too many authentication attempts. Please retry in ${Math.ceil(verdict.retryAfterSeconds / 60)} minute(s).`,
      );
    }

    await next();
  };
}
