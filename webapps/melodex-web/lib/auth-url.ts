/**
 * Build the OAuth/email confirmation callback URL for the current environment.
 * Must match an entry in Supabase → Authentication → URL Configuration → Redirect URLs.
 */
export function getAuthCallbackUrl(next = "/app"): string {
  const base =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000");

  return `${base}/auth/callback?next=${encodeURIComponent(next)}`;
}
