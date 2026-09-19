/**
 * Build the OAuth/email confirmation callback URL for the current environment.
 * Must match an entry in Supabase → Authentication → URL Configuration → Redirect URLs.
 *
 * Google OAuth `redirectTo` must be this path with no query string. Supabase
 * rejects unknown query params and falls back to Site URL (usually /app).
 * The post-login destination is stored in `melodex_post_login` instead.
 */
export function getAuthCallbackUrl(next?: string): string {
  const base =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000");

  const callback = `${base.replace(/\/+$/, "")}/auth/callback`;
  if (next && next !== "/app") {
    return `${callback}?next=${encodeURIComponent(next)}`;
  }
  return callback;
}
