import { Hono } from 'hono';
import { z } from 'zod';
import { getClientIp, rateLimitByIp } from '../middleware/rateLimit';
import { AuthService } from '../services/authService';
import type { AppBindings } from '../types/env';
import {
  clearAdminSessionCookie,
  getAdminSessionCookie,
  setAdminSessionCookie,
} from '../utils/cookies';
import { parseJsonBody } from '../utils/validation';

const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(64, 'Username cannot exceed 64 characters.')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username contains invalid characters.'),
  password: z
    .string()
    .min(1, 'Password is required.')
    .max(256, 'Password cannot exceed 256 characters.'),
});

const setupOwnerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(64, 'Username cannot exceed 64 characters.')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username contains invalid characters.'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(100, 'Full name cannot exceed 100 characters.'),
  password: z
    .string()
    .min(12, 'Owner password must be at least 12 characters.')
    .max(256, 'Password cannot exceed 256 characters.')
    .regex(/[A-Z]/, 'Password must include at least one uppercase letter.')
    .regex(/[a-z]/, 'Password must include at least one lowercase letter.')
    .regex(/[0-9]/, 'Password must include at least one number.')
    .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character.'),
});

export const authRoutes = new Hono<AppBindings>();

/**
 * POST /api/v1/auth/login
 * Rate-limited owner login setting an HttpOnly; Secure; SameSite=Strict JWT cookie.
 */
authRoutes.post(
  '/login',
  rateLimitByIp({
    keyPrefix: 'login_ip',
    maxAttempts: 15,
    windowSeconds: 900,
    lockoutSeconds: 900,
  }),
  async (c) => {
    const body = await parseJsonBody(c, loginSchema);
    const clientIp = getClientIp(c.req.raw.headers);
    const authService = new AuthService(c.env);

    const { user, token, ttlSeconds } = await authService.login(
      body.username,
      body.password,
      clientIp,
    );

    setAdminSessionCookie(c, token, ttlSeconds);

    return c.json({
      success: true,
      data: {
        authenticated: true,
        user,
      },
      meta: {
        timestamp: new Date().toISOString(),
        requestId: c.get('requestId'),
      },
    });
  },
);

/**
 * POST /api/v1/auth/logout
 * Clears the HTTP-only session cookie.
 */
authRoutes.post('/logout', (c) => {
  clearAdminSessionCookie(c);
  return c.json({
    success: true,
    data: {
      authenticated: false,
      user: null,
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

/**
 * GET /api/v1/auth/me
 * Returns the active owner session derived from the HTTP-only JWT cookie.
 */
authRoutes.get('/me', async (c) => {
  const token = getAdminSessionCookie(c);
  const authService = new AuthService(c.env);
  const user = await authService.resolveSessionUser(token);

  if (token && !user) {
    clearAdminSessionCookie(c);
  }

  return c.json({
    success: true,
    data: {
      authenticated: Boolean(user),
      user,
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

/**
 * POST /api/v1/auth/setup-owner
 * One-time initial owner creation endpoint guarded by `X-Setup-Secret` matching `SETUP_SECRET`.
 * Fails with 409 CONFLICT once any owner account exists.
 */
authRoutes.post(
  '/setup-owner',
  rateLimitByIp({
    keyPrefix: 'setup_ip',
    maxAttempts: 5,
    windowSeconds: 900,
    lockoutSeconds: 1800,
  }),
  async (c) => {
    const body = await parseJsonBody(c, setupOwnerSchema);
    const providedSecret = c.req.header('X-Setup-Secret');
    const authService = new AuthService(c.env);

    const user = await authService.setupInitialOwner(body, providedSecret);

    return c.json(
      {
        success: true,
        data: {
          user,
        },
        meta: {
          timestamp: new Date().toISOString(),
          requestId: c.get('requestId'),
        },
      },
      201,
    );
  },
);
