import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { requireAdmin } from './middleware/requireAdmin';
import { authRoutes } from './routes/auth';
import { adminEmployeeRoutes } from './routes/employees';
import { adminInventoryRoutes, publicCatalogRoutes } from './routes/inventory';
import { adminInvoiceRoutes } from './routes/invoices';
import { adminPayrollRoutes } from './routes/payroll';
import type { AppBindings } from './types/env';
import { AppError } from './utils/errors';

const app = new Hono<AppBindings>();

/**
 * Assigns a correlation request ID and hardens security response headers.
 */
app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);

  await next();

  c.header('X-Request-Id', requestId);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');

  if (
    c.req.path.startsWith('/api/v1/auth') ||
    c.req.path.startsWith('/api/v1/admin')
  ) {
    c.header('Cache-Control', 'no-store');
  }
});

/**
 * Strict CORS policy allowing only configured frontend origin(s) with credentials.
 * Wildcard '*' is intentionally rejected when credentials are enabled.
 */
app.use('/api/*', async (c, next) => {
  const allowedOrigins = (c.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');

  const corsMiddleware = cors({
    origin: (requestOrigin) => {
      if (!requestOrigin) {
        return null;
      }
      return allowedOrigins.includes(requestOrigin) ? requestOrigin : null;
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'X-Setup-Secret'],
    exposeHeaders: ['X-Request-Id', 'Retry-After'],
    maxAge: 86400,
  });

  return corsMiddleware(c, next);
});

/**
 * Health check endpoint (non-sensitive operational status only).
 */
app.get('/api/v1/health', (c) => {
  return c.json({
    success: true,
    data: {
      status: 'ok',
      service: 'solecraft-retail-api',
      environment: c.env.ENVIRONMENT || 'development',
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

/**
 * Public Read-Only Customer Catalog & R2 Footwear Image Serving.
 */
app.route('/api/v1/catalog', publicCatalogRoutes);

/**
 * Authentication routes (public login/logout/me/one-time setup).
 */
app.route('/api/v1/auth', authRoutes);

/**
 * Enforce server-side HTTP-only JWT verification on EVERY `/api/v1/admin/*` route.
 */
app.use('/api/v1/admin/*', requireAdmin);

app.get('/api/v1/admin/session', (c) => {
  const adminUser = c.get('adminUser');
  return c.json({
    success: true,
    data: {
      user: adminUser,
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: c.get('requestId'),
    },
  });
});

app.route('/api/v1/admin', adminInventoryRoutes);
app.route('/api/v1/admin', adminEmployeeRoutes);
app.route('/api/v1/admin', adminInvoiceRoutes);
app.route('/api/v1/admin', adminPayrollRoutes);

/**
 * Standardized 404 handler.
 */
app.notFound((c) => {
  return c.json(
    {
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'The requested API endpoint does not exist.',
      },
    },
    404,
  );
});

/**
 * Centralized Hono global error handler.
 * Maps AppError and HTTPException to typed ApiErrorResponse JSON without leaking internals.
 */
app.onError((err, c) => {
  if (err instanceof AppError) {
    return c.json(
      {
        success: false,
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      },
      err.status,
    );
  }

  if (err instanceof HTTPException) {
    return c.json(
      {
        success: false,
        error: {
          code: err.status === 401 ? 'UNAUTHORIZED' : 'VALIDATION_ERROR',
          message: err.message || 'Request could not be processed.',
        },
      },
      err.status,
    );
  }

  console.error('[Unhandled Worker Error]', {
    requestId: c.get('requestId'),
    path: c.req.path,
    method: c.req.method,
    errorName: err instanceof Error ? err.name : 'UnknownError',
  });

  return c.json(
    {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred. Please try again.',
      },
    },
    500,
  );
});

export default app;
