export function isSafeInternalPath(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\");
}

export function postLoginPath(searchParams: URLSearchParams): string {
  const next = searchParams.get("next") ?? "/";
  return isSafeInternalPath(next) ? next : "/";
}
