import keytar from 'keytar';

import type { AuthPublicSession, AuthUser } from '../../common/types';

export const SERVICE = 'melodex';
export const ACCOUNT = 'auth_token';

/** Pass-through for Google OAuth; site must redirect here with `?token=` (or hash) after sign-in. */
export const DESKTOP_AUTH_CALLBACK = 'melodex://auth';

const TOKEN_KEYS = ['token', 'access_token', 'jwt', 'session'] as const;

function pickTokenFromSearchParams(params: URLSearchParams): string | null {
  for (const key of TOKEN_KEYS) {
    const v = params.get(key)?.trim();
    if (v) {
      return v;
    }
  }
  return null;
}

function tokenFromMelodexUrl(u: URL): string | null {
  const fromQuery = pickTokenFromSearchParams(u.searchParams);
  if (fromQuery) {
    return fromQuery;
  }
  if (u.hash.length > 1) {
    return pickTokenFromSearchParams(new URLSearchParams(u.hash.startsWith('#') ? u.hash.slice(1) : u.hash));
  }
  return null;
}

function isAllowedMelodexAuthTarget(u: URL): boolean {
  const host = u.hostname.toLowerCase();
  if (['auth', 'oauth', 'desktop', 'callback', 'studio'].includes(host)) {
    return true;
  }
  const path = u.pathname.replace(/\/+$/, '') || '/';
  return path === '/auth' || path.startsWith('/auth/');
}

export function getMelodexLoginUrl(): string {
  const full = process.env.MELODEX_LOGIN_URL?.trim();
  if (full) {
    return full;
  }
  const page = process.env.MELODEX_LOGIN_PAGE_URL?.trim() ?? 'https://melodexstudio.com/login';
  const target = DESKTOP_AUTH_CALLBACK;
  let url: URL;
  try {
    url = new URL(page);
  } catch {
    url = new URL('https://melodexstudio.com/login');
  }
  const q = new URLSearchParams(url.search);
  q.set('redirect', target);
  q.set('callbackUrl', target);
  q.set('next', target);
  q.set('return_to', target);
  q.set('desktop', '1');
  q.set('source', 'melodex-desktop');
  url.search = q.toString();
  return url.toString();
}

let memoryToken: string | null = null;

export function getToken(): string | null {
  return memoryToken;
}

export function basicTokenShapeOk(token: string): boolean {
  const parts = token.split('.');
  return parts.length >= 3 && parts.every((p) => p.length > 0) && token.length >= 20;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const middle = token.split('.')[1];
  if (!middle) {
    return null;
  }
  const base64 = middle.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4;
  const padded = pad ? base64 + '='.repeat(4 - pad) : base64;
  try {
    const json = Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function userFromJwt(token: string): AuthUser | null {
  const payload = decodeJwtPayload(token);
  if (!payload) {
    return null;
  }
  const sub = typeof payload.sub === 'string' ? payload.sub : undefined;
  const emailRaw = typeof payload.email === 'string' ? payload.email.trim() : '';
  const id =
    (typeof payload.user_id === 'string' && payload.user_id.trim().length > 0
      ? payload.user_id.trim()
      : sub?.trim().length
        ? sub.trim()
        : emailRaw) || 'user';
  const email =
    emailRaw.length > 0
      ? emailRaw
      : sub && sub.includes('@')
        ? sub
        : '';
  return { id, email };
}

export function getPublicSession(): AuthPublicSession {
  if (!memoryToken) {
    return { isAuthenticated: false, user: null };
  }
  return { isAuthenticated: true, user: userFromJwt(memoryToken) };
}

export function authorizationHeaderRecord(): Record<string, string> {
  if (!memoryToken) {
    return {};
  }
  return { Authorization: `Bearer ${memoryToken}` };
}

export async function loadStoredToken(): Promise<void> {
  try {
    const stored = await keytar.getPassword(SERVICE, ACCOUNT);
    if (stored && basicTokenShapeOk(stored)) {
      memoryToken = stored;
    }
  } catch (err) {
    console.warn('[auth] keytar read failed', err);
  }
}

export async function setToken(token: string): Promise<void> {
  const trimmed = token.trim();
  if (!basicTokenShapeOk(trimmed)) {
    throw new Error('Invalid session token shape.');
  }
  memoryToken = trimmed;
  await keytar.setPassword(SERVICE, ACCOUNT, trimmed);
}

export async function clearToken(): Promise<void> {
  memoryToken = null;
  try {
    await keytar.deletePassword(SERVICE, ACCOUNT);
  } catch {
    /* best-effort */
  }
}

export function parseMelodexAuthUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'melodex:') {
      return null;
    }
    if (!isAllowedMelodexAuthTarget(u)) {
      return null;
    }
    const token = tokenFromMelodexUrl(u);
    return token ?? null;
  } catch {
    return null;
  }
}
