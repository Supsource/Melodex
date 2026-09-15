import { afterEach, describe, expect, it } from "vitest";

import {
  CURRENT_DESKTOP_VERSION,
  detectDownloadOs,
  desktopObjectUrl,
  formatDesktopBytes,
  getDesktopRelease,
} from "@/lib/desktop-release";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("desktop release catalog", () => {
  it("builds versioned S3 URLs from MELODEX_CONTENT_BASE_URL", () => {
    process.env.MELODEX_CONTENT_BASE_URL = "https://cdn.example.com";
    const release = getDesktopRelease();

    expect(CURRENT_DESKTOP_VERSION).toBe("1.0.2");
    expect(release.version).toBe("1.0.2");
    expect(release.macArm64).toBe(true);
    expect(release.macIntel).toBe(false);
    expect(release.winX64).toBe(true);
    expect(release.linux).toBe(false);

    expect(release.artifacts.macArm64Dmg.url).toBe(
      "https://cdn.example.com/desktop/v1.0.2/Melodex-Studio-1.0.2-arm64.dmg"
    );
    expect(release.artifacts.macArm64Zip.url).toBe(
      "https://cdn.example.com/desktop/v1.0.2/Melodex-Studio-1.0.2-arm64-mac.zip"
    );
    expect(release.artifacts.winX64Nsis.url).toBe(
      "https://cdn.example.com/desktop/v1.0.2/Melodex-Studio-Setup-1.0.2.exe"
    );
    expect(release.checksumsUrl).toBe(
      "https://cdn.example.com/desktop/v1.0.2/SHA256SUMS"
    );
    expect(release.artifacts.macArm64Dmg.byteSize).toBe(200298477);
    expect(release.artifacts.macArm64Dmg.sha256).toBe(
      "a8c3b0040a0bf146725eb1f3442c443af96b3776fe2be61f7fb3c66a2a0db45e"
    );
    expect(release.artifacts.macArm64Zip.byteSize).toBe(195275417);
    expect(release.artifacts.winX64Nsis.byteSize).toBe(178523942);
  });

  it("does not give Intel Mac or Linux an installer href", () => {
    const release = getDesktopRelease({
      MELODEX_CONTENT_BASE_URL: "https://cdn.example.com",
    });
    expect(release.macIntel).toBe(false);
    expect(release.linux).toBe(false);
    expect(Object.keys(release.artifacts).sort()).toEqual(
      ["macArm64Dmg", "macArm64Zip", "winX64Nsis"].sort()
    );
  });

  it("strips trailing slashes from the content origin", () => {
    expect(
      desktopObjectUrl("Melodex-Studio-1.0.2-arm64.dmg", {
        MELODEX_CONTENT_BASE_URL: "https://cdn.example.com/",
      })
    ).toBe("https://cdn.example.com/desktop/v1.0.2/Melodex-Studio-1.0.2-arm64.dmg");
  });

  it("formats installer sizes in MB", () => {
    expect(formatDesktopBytes(200298477)).toBe("191.02 MB");
    expect(formatDesktopBytes(195275417)).toBe("186.23 MB");
    expect(formatDesktopBytes(178523942)).toBe("170.25 MB");
  });
});

describe("detectDownloadOs", () => {
  it("detects macOS without treating iOS as Mac", () => {
    expect(
      detectDownloadOs(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        "MacIntel"
      )
    ).toBe("mac");
    expect(
      detectDownloadOs(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
        "iPhone"
      )
    ).toBe("other");
  });

  it("detects Windows and leaves Linux/unknown as other", () => {
    expect(
      detectDownloadOs(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Win32"
      )
    ).toBe("win");
    expect(detectDownloadOs("Mozilla/5.0 (X11; Linux x86_64)", "Linux x86_64")).toBe(
      "other"
    );
    expect(detectDownloadOs("Mozilla/5.0 (Android 14; Mobile)", "Linux armv8l")).toBe(
      "other"
    );
  });
});
