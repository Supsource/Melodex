export const CURRENT_DESKTOP_VERSION = "1.0.2";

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
    objectKey: "Melodex-Studio-1.0.2-arm64.dmg",
    downloadFilename: "Melodex Studio-1.0.2-arm64.dmg",
    byteSize: 200246245,
    sha256: "b449d4ddd4dad31be361c1f404a689b8698f0ee4d2ab7637361b54289659a6ac",
  },
  macArm64Zip: {
    id: "macArm64Zip",
    objectKey: "Melodex-Studio-1.0.2-arm64-mac.zip",
    downloadFilename: "Melodex Studio-1.0.2-arm64-mac.zip",
    byteSize: 195245482,
    sha256: "b1e1396a3e8b133f1e70ff5aa3bba5080038c1e693e6f36991d1d3239bbdac04",
  },
  winX64Nsis: {
    id: "winX64Nsis",
    objectKey: "Melodex-Studio-Setup-1.0.2.exe",
    downloadFilename: "Melodex Studio Setup 1.0.2.exe",
    byteSize: 178524421,
    sha256: "e2a644bc3e7e8b7703db9792b69b0875fcd2a17577e80837311edc3d9385a1f3",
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
