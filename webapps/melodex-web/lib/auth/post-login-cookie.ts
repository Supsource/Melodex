import type { NextResponse } from "next/server";

import { authCookieOptionsForHost } from "@/lib/auth/cookie-options";
import { isSafePostLoginTarget, resolvePostLoginTarget } from "@/lib/auth/paths";

export const POST_LOGIN_COOKIE = "melodex_post_login";

const MAX_AGE_SECONDS = 60 * 60;
const MAX_VALUE_LENGTH = 512;

export function resolveCallbackNext(
  searchParams: URLSearchParams,
  cookieValue?: string | null
): string {
  const fromQuery = searchParams.get("next");
  if (fromQuery) {
    return resolvePostLoginTarget(fromQuery);
  }
  return readPostLoginCookie(cookieValue) ?? "/app";
}

export function readPostLoginCookie(value: string | undefined | null): string | null {
  if (!value) {
    return null;
  }
  const candidates = [value];
  try {
    const decoded = decodeURIComponent(value);
    if (decoded !== value) {
      candidates.push(decoded);
    }
  } catch {
    // ignore malformed encoding
  }
  for (const candidate of candidates) {
    if (candidate.length <= MAX_VALUE_LENGTH && isSafePostLoginTarget(candidate)) {
      return candidate;
    }
  }
  return null;
}

function cookieBase(host: string, secure: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure,
    ...authCookieOptionsForHost(host, secure),
  };
}

export function writePostLoginCookie(
  response: NextResponse,
  host: string,
  secure: boolean,
  dest: string
) {
  const safe = isSafePostLoginTarget(dest) ? dest : "/app";
  response.cookies.set(POST_LOGIN_COOKIE, safe, {
    ...cookieBase(host, secure),
    maxAge: MAX_AGE_SECONDS,
  });
}

export function clearPostLoginCookie(response: NextResponse, host: string, secure: boolean) {
  response.cookies.set(POST_LOGIN_COOKIE, "", {
    ...cookieBase(host, secure),
    maxAge: 0,
  });
}
