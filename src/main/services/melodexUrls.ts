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

function isLoopbackApiUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch {
    return false;
  }
}

/** Website origin: PKCE exchange/refresh, MIDI packs, billing pages. */
export function melodexWebBaseUrl(
  env: Record<string, string | undefined> = process.env
): string {
  const explicit = env.MELODEX_WEB_URL?.trim();
  if (explicit) {
    return canonicalWebsiteOrigin(explicit);
  }
  const login = env.MELODEX_LOGIN_PAGE_URL?.trim();
  if (login) {
    try {
      return canonicalWebsiteOrigin(new URL(login).origin);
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
    if (!options.packaged || !isLoopbackApiUrl(stripped)) {
      return stripped;
    }
  }
  return options.packaged ? PRODUCTION_CONTROL_API : LOCAL_CONTROL_API;
}
