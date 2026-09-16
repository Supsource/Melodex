export const CURRENT_DESKTOP_VERSION = "1.0.4";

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
    objectKey: "Melodex-Studio-1.0.4-arm64.dmg",
    downloadFilename: "Melodex Studio-1.0.4-arm64.dmg",
    byteSize: 213444740,
    sha256: "b8990adb068ec0ac19283a6f5a7718f85967c988547fa510d4be7d94d4b00134",
  },
  macArm64Zip: {
    id: "macArm64Zip",
    objectKey: "Melodex-Studio-1.0.4-arm64-mac.zip",
    downloadFilename: "Melodex Studio-1.0.4-arm64-mac.zip",
    byteSize: 207318719,
    sha256: "c0796948a5a5aa69a7cd3acc059c91e66e81d176f5d6deb23fa9de4a51a99593",
  },
  winX64Nsis: {
    id: "winX64Nsis",
    objectKey: "Melodex-Studio-Setup-1.0.4.exe",
    downloadFilename: "Melodex Studio Setup 1.0.4.exe",
    byteSize: 189580281,
    sha256: "cebf732d6b051a47e062c6caf7cdb668eee7ae5303d8b41cdd515b719356183b",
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
