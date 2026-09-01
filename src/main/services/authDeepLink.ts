const FORBIDDEN_TOKEN_KEYS = ['token', 'access_token', 'jwt', 'session'] as const;

function isAllowedMelodexAuthTarget(u: URL): boolean {
  const host = u.hostname.toLowerCase();
  if (['auth', 'oauth', 'desktop', 'callback', 'studio'].includes(host)) {
    return true;
  }
  const path = u.pathname.replace(/\/+$/, '') || '/';
  return path === '/auth' || path.startsWith('/auth/');
}

export function deepLinkContainsJwtParam(raw: string): boolean {
  try {
    const u = new URL(raw);
    for (const key of FORBIDDEN_TOKEN_KEYS) {
      if (u.searchParams.get(key) || (u.hash && new URLSearchParams(u.hash.replace(/^#/, '')).get(key))) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function parseMelodexAuthCode(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'melodex:') {
      return null;
    }
    if (!isAllowedMelodexAuthTarget(u)) {
      return null;
    }
    if (deepLinkContainsJwtParam(raw)) {
      return null;
    }
    const code = u.searchParams.get('code')?.trim();
    if (!code || code.split('.').length >= 3) {
      return null;
    }
    return code;
  } catch {
    return null;
  }
}
