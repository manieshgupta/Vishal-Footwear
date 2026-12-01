import type { Env } from '../types/env';
import { AppError } from './errors';

export interface AdminJwtClaims {
  sub: string;
  username: string;
  fullName: string;
  role: 'OWNER';
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
}

const MIN_JWT_SECRET_LENGTH = 32;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Uint8Array | null {
  try {
    const padded = input
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(input.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function getValidatedJwtSecret(env: Env): string {
  const secret = env.JWT_SECRET?.trim();
  if (!secret || secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      'Server authentication configuration is incomplete.',
    );
  }
  return secret;
}

async function importHmacKey(secret: string, usage: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usage,
  );
}

/**
 * Signs an HS256 JWT for an authenticated Owner admin user using Worker env bindings.
 */
export async function signAdminJwt(
  payload: { id: string; username: string; fullName: string },
  env: Env,
): Promise<{ token: string; ttlSeconds: number }> {
  const secret = getValidatedJwtSecret(env);
  const ttlSeconds = Math.max(300, Number(env.JWT_TTL_SECONDS) || 43200);
  const nowSeconds = Math.floor(Date.now() / 1000);

  const header = { alg: 'HS256', typ: 'JWT' };
  const claims: AdminJwtClaims = {
    sub: payload.id,
    username: payload.username,
    fullName: payload.fullName,
    role: 'OWNER',
    iss: env.JWT_ISSUER || 'solecraft-retail-api',
    aud: env.JWT_AUDIENCE || 'solecraft-owner-portal',
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
    jti: crypto.randomUUID(),
  };

  const encodedHeader = base64UrlEncode(textEncoder.encode(JSON.stringify(header)));
  const encodedPayload = base64UrlEncode(textEncoder.encode(JSON.stringify(claims)));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const key = await importHmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(signingInput),
  );

  const encodedSignature = base64UrlEncode(new Uint8Array(signature));
  return {
    token: `${signingInput}.${encodedSignature}`,
    ttlSeconds,
  };
}

/**
 * Verifies an HS256 JWT signature, expiration, issuer, and audience.
 * Returns null if the token is malformed, tampered, or expired.
 */
export async function verifyAdminJwt(
  token: string,
  env: Env,
): Promise<AdminJwtClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const headerBytes = base64UrlDecode(encodedHeader);
  const payloadBytes = base64UrlDecode(encodedPayload);
  const signatureBytes = base64UrlDecode(encodedSignature);

  if (!headerBytes || !payloadBytes || !signatureBytes) {
    return null;
  }

  let parsedHeader: { alg?: string; typ?: string };
  let claims: AdminJwtClaims;
  try {
    parsedHeader = JSON.parse(textDecoder.decode(headerBytes));
    claims = JSON.parse(textDecoder.decode(payloadBytes));
  } catch {
    return null;
  }

  if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT') {
    return null;
  }

  const secret = getValidatedJwtSecret(env);
  const key = await importHmacKey(secret, ['verify']);
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const signatureValid = await crypto.subtle.verify(
    'HMAC',
    key,
    signatureBytes as BufferSource,
    textEncoder.encode(signingInput),
  );

  if (!signatureValid) {
    return null;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const expectedIssuer = env.JWT_ISSUER || 'solecraft-retail-api';
  const expectedAudience = env.JWT_AUDIENCE || 'solecraft-owner-portal';

  if (
    typeof claims.sub !== 'string' ||
    claims.role !== 'OWNER' ||
    claims.iss !== expectedIssuer ||
    claims.aud !== expectedAudience ||
    typeof claims.exp !== 'number' ||
    claims.exp <= nowSeconds
  ) {
    return null;
  }

  return claims;
}
