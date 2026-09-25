export function getSiteUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, "");
  }
  return "https://www.melodexstudio.com";
}

export function getPlaygroundUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_PLAYGROUND_URL?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, "");
  }
  return "https://playground.melodexstudio.com";
}

export function getPlaygroundLoginHref(): string {
  return `/login?next=${encodeURIComponent(getPlaygroundUrl())}`;
}
