export type AuthCookieOptions = {
  domain: string;
  path: string;
  sameSite: "lax";
  secure: boolean;
};

export function hostUsesSharedAuthCookies(hostHeader: string): boolean {
  const host = hostHeader.split(":")[0]?.toLowerCase() ?? "";
  return host === "melodexstudio.com" || host.endsWith(".melodexstudio.com");
}

export function authCookieOptionsForHost(
  hostHeader: string,
  secure: boolean
): AuthCookieOptions | undefined {
  if (!hostUsesSharedAuthCookies(hostHeader)) {
    return undefined;
  }
  return {
    domain: ".melodexstudio.com",
    path: "/",
    sameSite: "lax",
    secure,
  };
}

export function requestIsSecure(headersList: { get(name: string): string | null }): boolean {
  const proto = headersList.get("x-forwarded-proto") ?? headersList.get("x-forwarded-protocol");
  if (proto) {
    return proto.split(",")[0]?.trim() === "https";
  }
  return Boolean(process.env.VERCEL);
}

export function mergeAuthCookieOptions<T extends Record<string, unknown>>(
  options: T | undefined,
  extra: AuthCookieOptions | undefined
): T | (T & AuthCookieOptions) | undefined {
  if (!extra) {
    return options;
  }
  return { ...(options ?? ({} as T)), ...extra };
}
