function stripSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

const LOCAL_CONTROL_API = 'http://127.0.0.1:18080';
const PRODUCTION_CONTROL_API = 'https://api.melodexstudio.com';
const PRODUCTION_WEBSITE = 'https://www.melodexstudio.com';

/** Apex host 307s to www; desktop token refresh must hit www directly. */
export function canonicalWebsiteOrigin(raw: string): string {
  const stripped = stripSlash(raw);
  try {
    const url = new URL(stripped.includes('://') ? stripped : `https://${stripped}`);
    if (url.hostname.toLowerCase() === 'melodexstudio.com') {
      url.hostname = 'www.melodexstudio.com';
    }
    return stripSlash(url.origin);
  } catch {
    return stripped;
  }
}

export type ControlApiUrlOptions = {
  packaged: boolean;
};

export type WebBaseUrlOptions = {
  packaged?: boolean;
};

function isLoopbackHost(raw: string): boolean {
  try {
    const value = raw.includes('://') ? raw : `https://${raw}`;
    const host = new URL(value).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

function pickWebsiteOrigin(
  raw: string | undefined,
  packaged: boolean
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }
  const origin = canonicalWebsiteOrigin(trimmed);
  if (packaged && isLoopbackHost(origin)) {
    return null;
  }
  return origin;
}

/** Website origin: PKCE exchange/refresh, MIDI packs, billing pages. */
export function melodexWebBaseUrl(
  env: Record<string, string | undefined> = process.env,
  options: WebBaseUrlOptions = {}
): string {
  const packaged = options.packaged === true;
  const fromWeb = pickWebsiteOrigin(env.MELODEX_WEB_URL, packaged);
  if (fromWeb) {
    return fromWeb;
  }
  const login = env.MELODEX_LOGIN_PAGE_URL?.trim();
  if (login) {
    try {
      const fromLogin = pickWebsiteOrigin(new URL(login).origin, packaged);
      if (fromLogin) {
        return fromLogin;
      }
    } catch {
      /* fall through */
    }
  }
  return PRODUCTION_WEBSITE;
}

/**
 * Go control-plane API. Callers must pass `{ packaged }` explicitly.
 * Unpackaged default is :18080 (Adminer remains :8080). Packaged default is production.
 */
export function melodexControlApiUrl(
  env: Record<string, string | undefined>,
  options: ControlApiUrlOptions
): string {
  const explicit = env.MELODEX_API_URL?.trim();
  if (explicit) {
    const stripped = stripSlash(explicit);
    if (!options.packaged || !isLoopbackHost(stripped)) {
      return stripped;
    }
  }
  return options.packaged ? PRODUCTION_CONTROL_API : LOCAL_CONTROL_API;
}
