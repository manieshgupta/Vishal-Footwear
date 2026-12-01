import type { MiddlewareHandler } from 'hono';
import { AdminAuthRepository } from '../repositories/adminAuthRepository';
import type { AppBindings } from '../types/env';
import { clearAdminSessionCookie, getAdminSessionCookie } from '../utils/cookies';
import { unauthorizedError } from '../utils/errors';
import { verifyAdminJwt } from '../utils/jwt';

/**
 * Server-side authorization middleware applied to every `/api/v1/admin/*` route.
 * Verifies the `HttpOnly; Secure; SameSite=Strict` JWT cookie and confirms the
 * owner account remains active in D1.
 */
export const requireAdmin: MiddlewareHandler<AppBindings> = async (c, next) => {
  const token = getAdminSessionCookie(c);
  if (!token) {
    throw unauthorizedError('Owner authentication is required.');
  }

  const claims = await verifyAdminJwt(token, c.env);
  if (!claims) {
    clearAdminSessionCookie(c);
    throw unauthorizedError('Your session has expired or is invalid. Please sign in again.');
  }

  const repo = new AdminAuthRepository(c.env.DB);
  const adminUser = await repo.findActiveById(claims.sub);
  if (!adminUser) {
    clearAdminSessionCookie(c);
    throw unauthorizedError('Owner account is inactive or no longer exists.');
  }

  c.set('adminUser', adminUser);
  await next();
};
