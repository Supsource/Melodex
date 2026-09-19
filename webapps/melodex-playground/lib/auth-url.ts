export function getAuthCallbackUrl(next = "/"): string {
  const base =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3002");

  return `${base}/auth/callback?next=${encodeURIComponent(next)}`;
}
