import { hostUsesSharedAuthCookies } from "@/lib/auth/cookie-options";
import { getAuthSiteUrl } from "@/lib/site-url";

export function normalizePathname(pathname: string): string {
  return pathname.replace(/\/+$/, "") || "/";
}

export function isPlaygroundPublicPath(pathname: string): boolean {
  const path = normalizePathname(pathname);
  if (path === "/login" || path === "/auth/callback") {
    return true;
  }
  if (path === "/api" || path.startsWith("/api/")) {
    return true;
  }
  if (path.startsWith("/worklets")) {
    return true;
  }
  return false;
}

export function loginRedirectUrl(requestUrl: URL, pathname: string): URL {
  const next = pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/";
  if (hostUsesSharedAuthCookies(requestUrl.host)) {
    return marketingLoginRedirect(requestUrl, next);
  }
  const url = new URL("/login", requestUrl);
  url.searchParams.set("next", next);
  return url;
}

export function marketingLoginRedirect(requestUrl: URL, pathnameOrNext: string): URL {
  const login = new URL("/login", getAuthSiteUrl());
  const next =
    pathnameOrNext.startsWith("http://") || pathnameOrNext.startsWith("https://")
      ? pathnameOrNext
      : new URL(pathnameOrNext.startsWith("/") ? pathnameOrNext : "/", requestUrl.origin).href;
  login.searchParams.set("next", next);
  return login;
}

export { hostUsesSharedAuthCookies };
