import {
  desktopCompletePath,
  isValidS256ChallengeParam,
} from "./desktop-cookie";
import { getPlaygroundUrl } from "@/lib/site-url";

export function isSafeInternalPath(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\");
}

export { desktopCompletePath };

function allowedPlaygroundOrigins(): Set<string> {
  const origins = new Set<string>(["https://playground.melodexstudio.com"]);
  try {
    origins.add(new URL(getPlaygroundUrl()).origin);
  } catch {
    // ignore invalid env
  }
  origins.add("http://localhost:3002");
  origins.add("http://127.0.0.1:3002");
  return origins;
}

export function isSafePostLoginTarget(value: string): boolean {
  if (isSafeInternalPath(value)) {
    return true;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return false;
    }
    if (url.username || url.password) {
      return false;
    }
    return allowedPlaygroundOrigins().has(url.origin);
  } catch {
    return false;
  }
}

export function resolvePostLoginTarget(value: string, fallback = "/app"): string {
  return isSafePostLoginTarget(value) ? value : fallback;
}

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
  return resolvePostLoginTarget(next);
}

export function isAbsoluteUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}
