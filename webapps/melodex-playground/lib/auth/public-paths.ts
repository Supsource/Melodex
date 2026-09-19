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
  const url = new URL("/login", requestUrl);
  const next = pathname.startsWith("/") && !pathname.startsWith("//") ? pathname : "/";
  url.searchParams.set("next", next);
  return url;
}
