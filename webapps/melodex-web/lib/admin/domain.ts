import { NextResponse, type NextRequest } from "next/server";

/**
 * Admin host from env (`admin.melodexstudio.com` or `admin.localhost`).
 * Strips protocol, path, and port.
 */
export function getAdminHostname(): string | null {
  const raw =
    process.env.ADMIN_DOMAIN?.trim() ||
    process.env.NEXT_PUBLIC_ADMIN_DOMAIN?.trim();
  if (!raw) return null;
  return raw.replace(/^https?:\/\//, "").split("/")[0].split(":")[0].toLowerCase();
}

export function getRequestHostname(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-host");
  const host =
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("host") ||
    request.nextUrl.hostname;
  return host.split(":")[0].toLowerCase();
}

export function isAdminHostname(hostname: string, adminHost = getAdminHostname()): boolean {
  if (!adminHost) return false;
  return hostname === adminHost || hostname === `www.${adminHost}`;
}

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname.endsWith(".localhost");
}

function pathAllowsAdminHost(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  return (
    path === "/admin" ||
    path.startsWith("/admin/") ||
    path === "/login" ||
    path.startsWith("/auth/") ||
    path.startsWith("/api/")
  );
}

/**
 * Send `/admin` on the main domain to the admin subdomain, and keep the
 * admin host on `/admin` (plus login/auth/api).
 */
export function applyAdminHostRouting(request: NextRequest): NextResponse | null {
  const adminHost = getAdminHostname();
  if (!adminHost) return null;

  const hostname = getRequestHostname(request);
  const pathname = request.nextUrl.pathname;
  const path = pathname.replace(/\/+$/, "") || "/";
  const onAdminHost = isAdminHostname(hostname, adminHost);

  if (onAdminHost) {
    if (pathAllowsAdminHost(pathname)) return null;
    const url = request.nextUrl.clone();
    url.pathname = "/admin";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (path === "/admin" || path.startsWith("/admin/")) {
    const url = request.nextUrl.clone();
    url.hostname = adminHost;
    if (isLocalHostname(hostname) || isLocalHostname(adminHost)) {
      url.protocol = "http:";
      url.port = request.nextUrl.port || "3000";
    } else {
      url.protocol = "https:";
      url.port = "";
    }
    return NextResponse.redirect(url);
  }

  return null;
}

export function isAdminPath(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/admin");
}

export function getLogoutRedirect(): string {
  return isAdminPath() ? "/admin" : "/";
}
