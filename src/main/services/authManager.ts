import { app } from 'electron';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import keytar from 'keytar';

import type { AuthPublicSession, AuthUser } from '../../common/types';
import { parseMelodexAuthCode } from './authDeepLink';
import { melodexWebBaseUrl } from './melodexUrls';

function websiteOrigin(): string {
  return melodexWebBaseUrl(process.env, { packaged: app.isPackaged });
}

export {
  deepLinkContainsJwtParam,
  parseMelodexAuthCode,
  parseMelodexAuthCode as parseMelodexAuthUrl
} from './authDeepLink';

export { melodexControlApiUrl, melodexWebBaseUrl } from './melodexUrls';

export const SERVICE = 'melodex';
export const ACCOUNT = 'auth_session';
export const DESKTOP_AUTH_CALLBACK = 'melodex://auth';
const REFRESH_SKEW_MS = 120_000;
const PKCE_MAX_AGE_MS = 15 * 60 * 1000;

function pkceFilePath(): string {
  return join(app.getPath('userData'), 'desktop-pkce.json');
}

function persistPkceVerifier(verifier: string): void {
  pkceVerifier = verifier;
  try {
    writeFileSync(pkceFilePath(), JSON.stringify({ verifier, createdAt: Date.now() }), 'utf8');
  } catch (err) {
    console.warn('[auth] failed to persist PKCE verifier', err);
  }
}

function loadPkceVerifier(): string | null {
  if (pkceVerifier) {
    return pkceVerifier;
  }
  try {
    if (!existsSync(pkceFilePath())) {
      return null;
    }
    const parsed = JSON.parse(readFileSync(pkceFilePath(), 'utf8')) as {
      verifier?: unknown;
      createdAt?: unknown;
    };
    if (typeof parsed.verifier !== 'string' || typeof parsed.createdAt !== 'number') {
      return null;
    }
    if (Date.now() - parsed.createdAt > PKCE_MAX_AGE_MS) {
      clearPkceVerifier();
      return null;
    }
    pkceVerifier = parsed.verifier;
    return pkceVerifier;
  } catch {
    return null;
  }
}

function clearPkceVerifier(): void {
  pkceVerifier = null;
  try {
    unlinkSync(pkceFilePath());
  } catch {
    /* missing */
  }
}

type StoredSession = {
  access_token: string;
  refresh_token: string;
  expires_at?: number | string | null;
};

export type SessionRefreshResult = 'ok' | 'invalid' | 'unavailable';

let memorySession: StoredSession | null = null;
let pkceVerifier: string | null = null;
let refreshInFlight: Promise<SessionRefreshResult> | null = null;
const authSessionListeners = new Set<(session: AuthPublicSession) => void>();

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
  const page = process.env.MELODEX_LOGIN_PAGE_URL?.trim() ?? 'https://www.melodexstudio.com/login';
  let url: URL;
  try {
    url = new URL(page);
  } catch {
    url = new URL('https://www.melodexstudio.com/login');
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
  persistPkceVerifier(await generateCodeVerifier());
  const challenge = await codeChallengeS256(pkceVerifier!);
  return getMelodexLoginUrl(challenge);
}

export function peekPkceVerifier(): string | null {
  return loadPkceVerifier();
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
  if (!memorySession?.access_token && !memorySession?.refresh_token) {
    return { isAuthenticated: false, user: null };
  }
  const token = memorySession?.access_token;
  return { isAuthenticated: true, user: token ? userFromJwt(token) : null };
}

export function onAuthSessionChanged(listener: (session: AuthPublicSession) => void): () => void {
  authSessionListeners.add(listener);
  return () => {
    authSessionListeners.delete(listener);
  };
}

function notifyAuthSessionChanged(): void {
  const session = getPublicSession();
  for (const listener of authSessionListeners) {
    listener(session);
  }
}

export function storedExpiresAtMs(expiresAt: number | string | null | undefined): number | null {
  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt)) {
    return expiresAt > 1e12 ? expiresAt : expiresAt * 1000;
  }
  if (typeof expiresAt === 'string' && expiresAt.trim().length > 0) {
    const asNum = Number(expiresAt);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum > 1e12 ? asNum : asNum * 1000;
    }
    const parsed = Date.parse(expiresAt);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function jwtExpiryMs(token: string): number | null {
  const payload = decodeJwtPayload(token);
  if (!payload || typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return null;
  }
  return payload.exp * 1000;
}

export function isAccessTokenStale(
  session: { access_token: string; expires_at?: number | string | null },
  now = Date.now()
): boolean {
  const exp = storedExpiresAtMs(session.expires_at) ?? jwtExpiryMs(session.access_token);
  if (exp == null) {
    return false;
  }
  return exp - REFRESH_SKEW_MS <= now;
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
  notifyAuthSessionChanged();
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
  const hadSession = memorySession != null || loadPkceVerifier() != null;
  memorySession = null;
  clearPkceVerifier();
  try {
    await keytar.deletePassword(SERVICE, ACCOUNT);
  } catch {
    /* best-effort */
  }
  if (hadSession) {
    notifyAuthSessionChanged();
  }
}

async function postDesktopAuthJson(path: string, body: unknown): Promise<Response> {
  const url = `${websiteOrigin()}${path}`;
  const init: RequestInit = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'manual'
  };
  const response = await fetch(url, init);
  if (response.status === 0 || response.type === 'opaqueredirect') {
    return fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'follow'
    });
  }
  if (response.status === 307 || response.status === 308) {
    const location = response.headers.get('location');
    if (location) {
      return fetch(new URL(location, url).toString(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'follow'
      });
    }
  }
  return response;
}

export async function exchangeDesktopCode(code: string): Promise<void> {
  const verifier = loadPkceVerifier();
  if (!verifier) {
    throw new Error(
      'This window is not waiting for a browser sign-in. Click Sign in here, then finish in the browser.'
    );
  }
  const response = await postDesktopAuthJson('/api/auth/desktop/exchange', {
    code,
    code_verifier: verifier
  });
  if (!response.ok) {
    const expired = response.status === 410;
    throw new Error(
      expired
        ? 'Sign-in expired. Click Sign in again and return to the app within a minute.'
        : 'Desktop sign-in failed. Click Sign in again.'
    );
  }
  const data = (await response.json()) as StoredSession;
  await setSession(data);
  clearPkceVerifier();
}

let completeInFlight: Promise<void> | null = null;

export async function completeDesktopAuthFromUrl(rawUrl: string): Promise<void> {
  const code = parseMelodexAuthCode(rawUrl);
  if (!code) {
    throw new Error('Invalid sign-in link.');
  }
  await completeDesktopAuthFromCode(code);
}

export async function completeDesktopAuthFromCode(code: string): Promise<void> {
  if (getPublicSession().isAuthenticated) {
    return;
  }
  if (completeInFlight) {
    return completeInFlight;
  }
  completeInFlight = exchangeDesktopCode(code).finally(() => {
    completeInFlight = null;
  });
  return completeInFlight;
}

/** Poll the website for a code bound to this window's PKCE verifier (no deep link required). */
export async function claimDesktopSession(): Promise<'ok' | 'pending' | 'failed'> {
  const verifier = loadPkceVerifier();
  if (!verifier) {
    return 'failed';
  }
  if (getPublicSession().isAuthenticated) {
    return 'ok';
  }
  try {
    const response = await postDesktopAuthJson('/api/auth/desktop/claim', {
      code_verifier: verifier
    });
    if (response.status === 204 || response.status === 404 || response.status === 405) {
      return 'pending';
    }
    if (response.status === 410) {
      return 'failed';
    }
    if (!response.ok) {
      return response.status >= 500 ? 'pending' : 'failed';
    }
    const data = (await response.json()) as StoredSession;
    await setSession(data);
    clearPkceVerifier();
    return 'ok';
  } catch (err) {
    console.warn('[auth] desktop claim poll failed', err);
    return 'pending';
  }
}

async function performSessionRefresh(): Promise<SessionRefreshResult> {
  const refresh = memorySession?.refresh_token;
  if (!refresh) {
    return memorySession ? 'invalid' : 'unavailable';
  }
  try {
    const response = await postDesktopAuthJson('/api/auth/desktop/refresh', {
      refresh_token: refresh
    });
    if (response.status === 401 || response.status === 403) {
      return 'invalid';
    }
    if (!response.ok) {
      return 'unavailable';
    }
    const data = (await response.json()) as StoredSession;
    await setSession(data);
    return 'ok';
  } catch (err) {
    console.warn('[auth] desktop session refresh failed', err);
    return 'unavailable';
  }
}

export async function refreshDesktopSession(): Promise<boolean> {
  const result = await refreshDesktopSessionResult();
  return result === 'ok';
}

export async function refreshDesktopSessionResult(): Promise<SessionRefreshResult> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  refreshInFlight = performSessionRefresh().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export async function ensureFreshSession(): Promise<boolean> {
  if (!memorySession?.access_token && !memorySession?.refresh_token) {
    return false;
  }
  if (memorySession.access_token && !isAccessTokenStale(memorySession)) {
    return true;
  }
  const result = await refreshDesktopSessionResult();
  if (result === 'ok') {
    return true;
  }
  if (result === 'invalid') {
    await clearToken();
    return false;
  }
  return Boolean(memorySession?.access_token);
}

export function melodexApiBaseUrl(): string {
  return websiteOrigin();
}
