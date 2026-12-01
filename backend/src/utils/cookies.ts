import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppBindings } from '../types/env';

export const ADMIN_SESSION_COOKIE_NAME = 'solecraft_admin_session';

/**
 * Sets the admin JWT inside a strictly hardened HttpOnly; Secure; SameSite=Strict cookie.
 * Never exposed to JavaScript or stored in localStorage/sessionStorage.
 */
export function setAdminSessionCookie(
  c: Context<AppBindings>,
  token: string,
  maxAgeSeconds: number,
): void {
  setCookie(c, ADMIN_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

/**
 * Reads the admin JWT from the request cookie header.
 */
export function getAdminSessionCookie(c: Context<AppBindings>): string | undefined {
  return getCookie(c, ADMIN_SESSION_COOKIE_NAME);
}

/**
 * Clears the admin session cookie with matching security attributes.
 */
export function clearAdminSessionCookie(c: Context<AppBindings>): void {
  deleteCookie(c, ADMIN_SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'Strict',
    path: '/',
  });
}
