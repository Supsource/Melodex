export function getAuthCallbackUrl(next = "/dashboard"): string {
  const base =
    typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3001");

  return `${base}/auth/callback?next=${encodeURIComponent(next)}`;
}

export function getAppUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ??
    "https://melodexstudio.com"
  );
}
