export const DESKTOP_PKCE_COOKIE = "melodex_desktop_pkce";

export function isValidS256ChallengeParam(challenge: string): boolean {
  return /^[A-Za-z0-9_-]{32,128}$/.test(challenge);
}

export function desktopCompletePath(codeChallenge: string, method = "S256"): string {
  const params = new URLSearchParams({
    code_challenge: codeChallenge,
    code_challenge_method: method,
  });
  return `/auth/desktop/complete?${params.toString()}`;
}

export function readDesktopChallengeFromCookie(
  value: string | undefined
): string | null {
  const challenge = value?.trim() ?? "";
  if (!isValidS256ChallengeParam(challenge)) {
    return null;
  }
  return challenge;
}
