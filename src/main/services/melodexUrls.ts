function stripSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Website origin: PKCE exchange/refresh, MIDI packs, billing pages. */
export function melodexWebBaseUrl(
  env: Record<string, string | undefined> = process.env
): string {
  const explicit = env.MELODEX_WEB_URL?.trim();
  if (explicit) {
    return stripSlash(explicit);
  }
  const login = env.MELODEX_LOGIN_PAGE_URL?.trim();
  if (login) {
    try {
      return new URL(login).origin;
    } catch {
      /* fall through */
    }
  }
  return 'https://melodexstudio.com';
}

/** Go control-plane API. Local default is :18080 (Adminer remains :8080). */
export function melodexControlApiUrl(
  env: Record<string, string | undefined> = process.env
): string {
  return stripSlash(env.MELODEX_API_URL?.trim() || 'http://127.0.0.1:18080');
}
