export const CURRENT_DESKTOP_VERSION = "1.0.3";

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
    objectKey: "Melodex-Studio-1.0.3-arm64.dmg",
    downloadFilename: "Melodex Studio-1.0.3-arm64.dmg",
    byteSize: 213412443,
    sha256: "25465d19bb6dc82ad393f8b6d5a6db0e13a1e8a3a4b012a73d59d03b9388dac4",
  },
  macArm64Zip: {
    id: "macArm64Zip",
    objectKey: "Melodex-Studio-1.0.3-arm64-mac.zip",
    downloadFilename: "Melodex Studio-1.0.3-arm64-mac.zip",
    byteSize: 207247419,
    sha256: "29f4bcd36991f40e0d8416ab2c1c0fd526071996d5aaf8da370f837a62dc5634",
  },
  winX64Nsis: {
    id: "winX64Nsis",
    objectKey: "Melodex-Studio-Setup-1.0.3.exe",
    downloadFilename: "Melodex Studio Setup 1.0.3.exe",
    byteSize: 189532582,
    sha256: "ac9abfdbf8119b1c3f41956d81bfba5547195055ed98a057f5cd6d4c9d7584c5",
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
