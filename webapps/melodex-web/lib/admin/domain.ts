/**
 * Admin domain detection utilities.
 *
 * The admin panel is now served at /admin on the main domain.
 * No subdomain detection needed.
 */
export function isAdminPath(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/admin");
}

export function getLogoutRedirect(): string {
  return isAdminPath() ? "/admin" : "/";
}
