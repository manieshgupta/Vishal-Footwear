/**
 * Cryptographic utilities using the standard Web Crypto API (Cloudflare Workers native).
 * Implements PBKDF2-SHA256 password hashing with random per-user salts and constant-time comparison.
 */

const PBKDF2_ALGORITHM = 'pbkdf2_sha256';
// Cloudflare Workers Web Crypto limits PBKDF2 to 100,000 iterations maximum.
const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTE_LENGTH = 16;
const DERIVED_KEY_BITS = 256;

const textEncoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Constant-time byte array comparison to prevent timing side-channel leaks.
 */
export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Constant-time UTF-8 string comparison for secrets (e.g. SETUP_SECRET).
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bytesA = textEncoder.encode(a);
  const bytesB = textEncoder.encode(b);
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < bytesA.length ? bytesA[i] : 0;
    const byteB = i < bytesB.length ? bytesB[i] : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

async function derivePbkdf2Key(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    DERIVED_KEY_BITS,
  );

  return new Uint8Array(derivedBits);
}

/**
 * Hashes a plaintext password with PBKDF2-SHA256 and a 128-bit cryptographic random salt.
 * Output format: `pbkdf2_sha256$100000$<salt_hex>$<hash_hex>`
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTE_LENGTH));
  const derived = await derivePbkdf2Key(password, salt, PBKDF2_ITERATIONS);
  return `${PBKDF2_ALGORITHM}$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

/**
 * Verifies a plaintext password against a stored PBKDF2-SHA256 hash string.
 */
export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 4) {
    return false;
  }

  const [algorithm, iterStr, saltHex, hashHex] = parts;
  if (algorithm !== PBKDF2_ALGORITHM) {
    return false;
  }

  const iterations = Number(iterStr);
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 100_000) {
    return false;
  }

  const salt = hexToBytes(saltHex);
  const expectedHash = hexToBytes(hashHex);
  if (!salt || !expectedHash || expectedHash.length !== DERIVED_KEY_BITS / 8) {
    return false;
  }

  const actualHash = await derivePbkdf2Key(password, salt, iterations);
  return timingSafeEqualBytes(actualHash, expectedHash);
}

/**
 * Precomputed dummy hash used when a login username does not exist so response
 * timing remains consistent with real PBKDF2 verification.
 */
export const DUMMY_PASSWORD_HASH =
  'pbkdf2_sha256$100000$00112233445566778899aabbccddeeff$00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
