import type { D1Database } from '@cloudflare/workers-types';
import type { AdminUser } from '../../../shared/types';

export interface AdminUserRow {
  id: string;
  username: string;
  password_hash: string;
  full_name: string;
  is_active: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RateLimitRow {
  rate_key: string;
  attempts: number;
  window_start: string;
  locked_until: string | null;
  updated_at: string;
}

export function mapAdminUserRow(row: AdminUserRow): AdminUser {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    isActive: row.is_active === 1,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  };
}

/**
 * Data-access repository for owner authentication and persistent D1 rate limiting.
 * All queries strictly use parameterized D1 `.bind()` statements.
 */
export class AdminAuthRepository {
  constructor(private readonly db: D1Database) {}

  async findByUsername(username: string): Promise<AdminUserRow | null> {
    const row = await this.db
      .prepare(
        `SELECT id, username, password_hash, full_name, is_active, last_login_at, created_at, updated_at
         FROM admin_users
         WHERE username = ?
         LIMIT 1`,
      )
      .bind(username)
      .first<AdminUserRow>();

    return row ?? null;
  }

  async findActiveById(id: string): Promise<AdminUser | null> {
    const row = await this.db
      .prepare(
        `SELECT id, username, password_hash, full_name, is_active, last_login_at, created_at, updated_at
         FROM admin_users
         WHERE id = ? AND is_active = 1
         LIMIT 1`,
      )
      .bind(id)
      .first<AdminUserRow>();

    return row ? mapAdminUserRow(row) : null;
  }

  async countAdminUsers(): Promise<number> {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS count FROM admin_users')
      .first<{ count: number }>();

    return Number(row?.count ?? 0);
  }

  async createAdminUser(input: {
    id: string;
    username: string;
    passwordHash: string;
    fullName: string;
  }): Promise<AdminUser> {
    await this.db
      .prepare(
        `INSERT INTO admin_users (id, username, password_hash, full_name, is_active)
         VALUES (?, ?, ?, ?, 1)`,
      )
      .bind(input.id, input.username, input.passwordHash, input.fullName)
      .run();

    const created = await this.findActiveById(input.id);
    if (!created) {
      throw new Error('Failed to load created owner account.');
    }
    return created;
  }

  async recordLastLogin(id: string, isoTimestamp: string): Promise<void> {
    await this.db
      .prepare(
        `UPDATE admin_users
         SET last_login_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(isoTimestamp, isoTimestamp, id)
      .run();
  }

  async getRateLimit(rateKey: string): Promise<RateLimitRow | null> {
    const row = await this.db
      .prepare(
        `SELECT rate_key, attempts, window_start, locked_until, updated_at
         FROM auth_rate_limits
         WHERE rate_key = ?
         LIMIT 1`,
      )
      .bind(rateKey)
      .first<RateLimitRow>();

    return row ?? null;
  }

  async upsertRateLimit(input: {
    rateKey: string;
    attempts: number;
    windowStart: string;
    lockedUntil: string | null;
  }): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO auth_rate_limits (rate_key, attempts, window_start, locked_until, updated_at)
         VALUES (?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
         ON CONFLICT(rate_key) DO UPDATE SET
           attempts = excluded.attempts,
           window_start = excluded.window_start,
           locked_until = excluded.locked_until,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
      )
      .bind(input.rateKey, input.attempts, input.windowStart, input.lockedUntil)
      .run();
  }

  async clearRateLimit(rateKey: string): Promise<void> {
    await this.db
      .prepare('DELETE FROM auth_rate_limits WHERE rate_key = ?')
      .bind(rateKey)
      .run();
  }
}
