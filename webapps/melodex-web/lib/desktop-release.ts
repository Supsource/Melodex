export const CURRENT_DESKTOP_VERSION = "1.1.2";

export type DesktopArtifactId = "macArm64Dmg" | "macArm64Zip" | "winX64Nsis";

export type DownloadOsHint = "mac" | "win" | "other";

export type DesktopArtifact = {
  id: DesktopArtifactId;
  objectKey: string;
  downloadFilename: string;
  byteSize: number;
  sha256: string;
  url: string;
};

export type DesktopRelease = {
  version: string;
  macArm64: true;
  macIntel: false;
  winX64: true;
  linux: false;
  checksumsUrl: string;
  artifacts: Record<DesktopArtifactId, DesktopArtifact>;
};

const ARTIFACT_SPECS: Record<
  DesktopArtifactId,
  Omit<DesktopArtifact, "url">
> = {
  macArm64Dmg: {
    id: "macArm64Dmg",
    objectKey: "Melodex-Studio-1.1.2-arm64.dmg",
    downloadFilename: "Melodex Studio-1.1.2-arm64.dmg",
    byteSize: 214473173,
    sha256: "898c54798ce143c65da0925d2894abe15489609c5c176eec14a0a2a53879843e",
  },
  macArm64Zip: {
    id: "macArm64Zip",
    objectKey: "Melodex-Studio-1.1.2-arm64-mac.zip",
    downloadFilename: "Melodex Studio-1.1.2-arm64-mac.zip",
    byteSize: 208773679,
    sha256: "00056511053e70279c2c3243724f3d4e7c333bd3ca78439c4675923940368d13",
  },
  winX64Nsis: {
    id: "winX64Nsis",
    objectKey: "Melodex-Studio-Setup-1.1.2.exe",
    downloadFilename: "Melodex Studio Setup 1.1.2.exe",
    byteSize: 192108930,
    sha256: "2a87f4efd80e8d08c630127425234db4bd5ca3cf467f9a2f8864825d167ab392",
  },
};

export function contentBaseUrl(
  env: Record<string, string | undefined> = process.env
): string {
  return (env.MELODEX_CONTENT_BASE_URL ?? "").replace(/\/+$/, "");
}

export function desktopObjectUrl(
  objectKey: string,
  env: Record<string, string | undefined> = process.env
): string {
  const base = contentBaseUrl(env);
  const path = `desktop/v${CURRENT_DESKTOP_VERSION}/${objectKey.replace(/^\/+/, "")}`;
  return base ? `${base}/${path}` : `/${path}`;
}

export function formatDesktopBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectDownloadOs(userAgent: string, platform = ""): DownloadOsHint {
  const ua = userAgent.toLowerCase();
  const p = platform.toLowerCase();
  if (/iphone|ipad|ipod|android/.test(ua)) {
    return "other";
  }
  if (p.includes("mac") || ua.includes("macintosh") || ua.includes("mac os")) {
    return "mac";
  }
  if (p.includes("win") || ua.includes("windows")) {
    return "win";
  }
  return "other";
}

export function getDesktopRelease(
  env: Record<string, string | undefined> = process.env
): DesktopRelease {
  const artifacts = {
    macArm64Dmg: {
      ...ARTIFACT_SPECS.macArm64Dmg,
      url: desktopObjectUrl(ARTIFACT_SPECS.macArm64Dmg.objectKey, env),
    },
    macArm64Zip: {
      ...ARTIFACT_SPECS.macArm64Zip,
      url: desktopObjectUrl(ARTIFACT_SPECS.macArm64Zip.objectKey, env),
    },
    winX64Nsis: {
      ...ARTIFACT_SPECS.winX64Nsis,
      url: desktopObjectUrl(ARTIFACT_SPECS.winX64Nsis.objectKey, env),
    },
  } satisfies Record<DesktopArtifactId, DesktopArtifact>;

  return {
    version: CURRENT_DESKTOP_VERSION,
    macArm64: true,
    macIntel: false,
    winX64: true,
    linux: false,
    checksumsUrl: desktopObjectUrl("SHA256SUMS", env),
    artifacts,
  };
}
