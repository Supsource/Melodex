import keytar from 'keytar';

import type { AuthPublicSession, AuthUser } from '../../common/types';
import { melodexWebBaseUrl } from './melodexUrls';

export {
  deepLinkContainsJwtParam,
  parseMelodexAuthCode,
  parseMelodexAuthCode as parseMelodexAuthUrl
} from './authDeepLink';

export { melodexControlApiUrl, melodexWebBaseUrl } from './melodexUrls';

export const SERVICE = 'melodex';
export const ACCOUNT = 'auth_session';
export const DESKTOP_AUTH_CALLBACK = 'melodex://auth';

type StoredSession = {
  access_token: string;
  refresh_token: string;
  expires_at?: number | null;
};

let memorySession: StoredSession | null = null;
let pkceVerifier: string | null = null;

function base64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

export async function generateCodeVerifier(): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64Url(bytes);
}

export async function codeChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export function getMelodexLoginUrl(codeChallenge: string): string {
  const page = process.env.MELODEX_LOGIN_PAGE_URL?.trim() ?? 'https://melodexstudio.com/login';
  let url: URL;
  try {
    url = new URL(page);
  } catch {
    url = new URL('https://melodexstudio.com/login');
  }
  const q = new URLSearchParams(url.search);
  q.set('desktop', '1');
  q.set('source', 'melodex-desktop');
  q.set('code_challenge', codeChallenge);
  q.set('code_challenge_method', 'S256');
  url.search = q.toString();
  return url.toString();
}

export async function beginDesktopLogin(): Promise<string> {
  pkceVerifier = await generateCodeVerifier();
  const challenge = await codeChallengeS256(pkceVerifier);
  return getMelodexLoginUrl(challenge);
}

export function peekPkceVerifier(): string | null {
  return pkceVerifier;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const middle = token.split('.')[1];
  if (!middle) {
    return null;
  }
  const base64 = middle.replace(/-/g, '+').replace(/\//g, '/');
  const pad = base64.length % 4;
  const padded = pad ? base64 + '='.repeat(4 - pad) : base64;
  try {
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as Record<string, unknown>;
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
        : '') || 'user';
  return { id, email: emailRaw };
}

export function basicTokenShapeOk(token: string): boolean {
  const parts = token.split('.');
  return parts.length >= 3 && parts.every((p) => p.length > 0) && token.length >= 20;
}

export function getToken(): string | null {
  return memorySession?.access_token ?? null;
}

export function getRefreshToken(): string | null {
  return memorySession?.refresh_token ?? null;
}

export function getPublicSession(): AuthPublicSession {
  if (!memorySession?.access_token) {
    return { isAuthenticated: false, user: null };
  }
  return { isAuthenticated: true, user: userFromJwt(memorySession.access_token) };
}

export function authorizationHeaderRecord(): Record<string, string> {
  if (!memorySession?.access_token) {
    return {};
  }
  return { Authorization: `Bearer ${memorySession.access_token}` };
}

async function persistSession(session: StoredSession): Promise<void> {
  memorySession = session;
  await keytar.setPassword(SERVICE, ACCOUNT, JSON.stringify(session));
}

export async function setSession(session: StoredSession): Promise<void> {
  if (!basicTokenShapeOk(session.access_token) || !session.refresh_token) {
    throw new Error('Invalid session');
  }
  await persistSession(session);
}

export async function loadStoredToken(): Promise<void> {
  try {
    const stored = await keytar.getPassword(SERVICE, ACCOUNT);
    if (!stored) {
      return;
    }
    if (stored.startsWith('{')) {
      const parsed = JSON.parse(stored) as StoredSession;
      if (parsed.access_token && parsed.refresh_token) {
        memorySession = parsed;
      }
      return;
    }
    await keytar.deletePassword(SERVICE, ACCOUNT);
  } catch (err) {
    console.warn('[auth] keytar read failed', err);
  }
}

export async function clearToken(): Promise<void> {
  memorySession = null;
  pkceVerifier = null;
  try {
    await keytar.deletePassword(SERVICE, ACCOUNT);
  } catch {
    /* best-effort */
  }
}

export async function exchangeDesktopCode(code: string): Promise<void> {
  const verifier = pkceVerifier;
  if (!verifier) {
    throw new Error('Missing PKCE verifier');
  }
  const response = await fetch(`${melodexWebBaseUrl()}/api/auth/desktop/exchange`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier })
  });
  pkceVerifier = null;
  if (!response.ok) {
    throw new Error('Desktop code exchange failed');
  }
  const data = (await response.json()) as StoredSession;
  await setSession(data);
}

export async function refreshDesktopSession(): Promise<boolean> {
  const refresh = memorySession?.refresh_token;
  if (!refresh) {
    return false;
  }
  const response = await fetch(`${melodexWebBaseUrl()}/api/auth/desktop/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: refresh })
  });
  if (!response.ok) {
    return false;
  }
  const data = (await response.json()) as StoredSession;
  await setSession(data);
  return true;
}

export function melodexApiBaseUrl(): string {
  return melodexWebBaseUrl();
}
