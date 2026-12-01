import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import type { AdminUser } from '../../../shared/types';

/**
 * Cloudflare Worker environment bindings and secrets.
 * Secrets (JWT_SECRET, SETUP_SECRET) must be provisioned via `wrangler secret put`
 * in production or `backend/.dev.vars` locally.
 */
export interface Env {
  DB: D1Database;
  FOOTWEAR_IMAGES: R2Bucket;
  ENVIRONMENT: string;
  CORS_ORIGIN: string;
  R2_PUBLIC_BASE_URL: string;
  MAX_UPLOAD_BYTES: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  JWT_TTL_SECONDS: string;
  JWT_SECRET: string;
  SETUP_SECRET?: string;
}

/**
 * Hono request context variables populated by middleware.
 */
export interface AppVariables {
  requestId: string;
  adminUser?: AdminUser;
}

export interface AppBindings {
  Bindings: Env;
  Variables: AppVariables;
}
