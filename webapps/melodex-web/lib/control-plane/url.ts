export function bearerFromRequest(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (!authorization?.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  return authorization.slice(7).trim() || null;
}

export function controlApiBaseUrl(
  env: Record<string, string | undefined> = process.env
): string {
  return (env.MELODEX_API_URL?.trim() || "http://127.0.0.1:18080").replace(
    /\/+$/,
    ""
  );
}
