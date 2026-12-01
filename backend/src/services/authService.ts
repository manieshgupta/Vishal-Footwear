import type { AdminUser } from '../../../shared/types';
import {
  checkAndIncrementRateLimit,
} from '../middleware/rateLimit';
import {
  AdminAuthRepository,
  mapAdminUserRow,
} from '../repositories/adminAuthRepository';
import type { Env } from '../types/env';
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  timingSafeEqualStrings,
  verifyPassword,
} from '../utils/crypto';
import {
  conflictError,
  forbiddenError,
  rateLimitedError,
  unauthorizedError,
} from '../utils/errors';
import { signAdminJwt, verifyAdminJwt } from '../utils/jwt';

const USER_LOCKOUT_OPTIONS = {
  maxAttempts: 5,
  windowSeconds: 900, // 15 minutes
  lockoutSeconds: 900, // 15 minutes
} as const;

export interface LoginResult {
  user: AdminUser;
  token: string;
  ttlSeconds: number;
}

export class AuthService {
  private readonly repo: AdminAuthRepository;

  constructor(private readonly env: Env) {
    this.repo = new AdminAuthRepository(env.DB);
  }

  /**
   * Authenticates the shop owner using PBKDF2 password verification and issues
   * a signed HS256 JWT. Enforces both IP-level and per-username brute-force lockouts.
   */
  async login(
    rawUsername: string,
    password: string,
    clientIp: string,
  ): Promise<LoginResult> {
    const username = rawUsername.trim().toLowerCase();
    const userRateKey = `login_user:${username}`;

    // Check if the username is already temporarily locked out before running PBKDF2
    const existingUserLimit = await this.repo.getRateLimit(userRateKey);
    if (existingUserLimit?.locked_until) {
      const lockedUntilMs = Date.parse(existingUserLimit.locked_until);
      if (!Number.isNaN(lockedUntilMs) && lockedUntilMs > Date.now()) {
        const retryMins = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 60_000));
        throw rateLimitedError(
          `Account temporarily locked due to repeated failed attempts. Try again in ${retryMins} minute(s).`,
        );
      }
    }

    const userRow = await this.repo.findByUsername(username);
    const hashToCheck = userRow ? userRow.password_hash : DUMMY_PASSWORD_HASH;
    const passwordMatches = await verifyPassword(password, hashToCheck);

    if (!userRow || userRow.is_active !== 1 || !passwordMatches) {
      const verdict = await checkAndIncrementRateLimit(
        this.repo,
        userRateKey,
        USER_LOCKOUT_OPTIONS,
      );
      if (!verdict.allowed) {
        throw rateLimitedError(
          'Too many failed login attempts. Account locked for 15 minutes.',
        );
      }
      throw unauthorizedError('Invalid username or password.');
    }

    // Clear rate-limit counters on successful authentication
    await Promise.all([
      this.repo.clearRateLimit(userRateKey),
      this.repo.clearRateLimit(`login_ip:${clientIp}`),
    ]);

    const nowIso = new Date().toISOString();
    await this.repo.recordLastLogin(userRow.id, nowIso);

    const user = mapAdminUserRow({
      ...userRow,
      last_login_at: nowIso,
    });

    const { token, ttlSeconds } = await signAdminJwt(
      {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
      },
      this.env,
    );

    return { user, token, ttlSeconds };
  }

  /**
   * Resolves the current authenticated owner from a cookie JWT, or returns null
   * if the token is missing, invalid, expired, or belongs to an inactive user.
   */
  async resolveSessionUser(token: string | undefined): Promise<AdminUser | null> {
    if (!token) {
      return null;
    }

    const claims = await verifyAdminJwt(token, this.env);
    if (!claims) {
      return null;
    }

    return this.repo.findActiveById(claims.sub);
  }

  /**
   * One-time owner bootstrap guarded by the server `SETUP_SECRET` binding.
   * Refuses execution if `SETUP_SECRET` is unset or if any admin user already exists.
   */
  async setupInitialOwner(
    input: { username: string; password: string; fullName: string },
    providedSetupSecret: string | undefined,
  ): Promise<AdminUser> {
    const expectedSecret = this.env.SETUP_SECRET?.trim();
    if (!expectedSecret || expectedSecret.length < 24) {
      throw forbiddenError(
        'One-time owner setup is disabled because SETUP_SECRET is not configured.',
      );
    }

    if (
      !providedSetupSecret ||
      !timingSafeEqualStrings(providedSetupSecret.trim(), expectedSecret)
    ) {
      throw forbiddenError('Invalid setup secret.');
    }

    const existingCount = await this.repo.countAdminUsers();
    if (existingCount > 0) {
      throw conflictError('Owner account has already been initialized.');
    }

    const passwordHash = await hashPassword(input.password);
    return this.repo.createAdminUser({
      id: crypto.randomUUID(),
      username: input.username.trim().toLowerCase(),
      passwordHash,
      fullName: input.fullName.trim(),
    });
  }
}
