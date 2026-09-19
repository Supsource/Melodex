export function getSiteUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, "");
  }
  return "https://playground.melodexstudio.com";
}

export function getAuthSiteUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_AUTH_SITE_URL?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, "");
  }
  return "https://www.melodexstudio.com";
}

export function studioDownloadUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_STUDIO_DOWNLOAD_URL?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/+$/, "");
  }
  return "https://www.melodexstudio.com/download";
}
