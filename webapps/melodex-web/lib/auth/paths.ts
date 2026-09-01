import {
  desktopCompletePath,
  isValidS256ChallengeParam,
} from "./desktop-cookie";

export function isSafeInternalPath(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\");
}

export { desktopCompletePath };

export function postLoginPath(searchParams: URLSearchParams): string {
  const challenge =
    searchParams.get("code_challenge")?.trim() ||
    searchParams.get("desktop_challenge")?.trim() ||
    "";
  const desktop =
    searchParams.get("desktop") === "1" || searchParams.get("source") === "melodex-desktop";

  if (desktop) {
    const method = searchParams.get("code_challenge_method")?.trim() || "S256";
    if (!isValidS256ChallengeParam(challenge)) {
      return "/login?error=desktop_missing_challenge";
    }
    return desktopCompletePath(challenge, method);
  }

  const next = searchParams.get("next") ?? "/app";
  if (isSafeInternalPath(next)) {
    return next;
  }
  return "/app";
}
