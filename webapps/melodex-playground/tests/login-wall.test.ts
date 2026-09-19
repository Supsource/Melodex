import { describe, expect, it } from "vitest";

import { isPlaygroundPublicPath, loginRedirectUrl } from "../lib/auth/public-paths";

describe("playground login wall paths", () => {
  it("allows login, auth callback, API, and worklets", () => {
    expect(isPlaygroundPublicPath("/login")).toBe(true);
    expect(isPlaygroundPublicPath("/auth/callback")).toBe(true);
    expect(isPlaygroundPublicPath("/api/playground/generate")).toBe(true);
    expect(isPlaygroundPublicPath("/api/soundfont")).toBe(true);
    expect(isPlaygroundPublicPath("/worklets/spessasynth_processor.js")).toBe(true);
  });

  it("protects the DAW homepage", () => {
    expect(isPlaygroundPublicPath("/")).toBe(false);
    expect(isPlaygroundPublicPath("/studio")).toBe(false);
    const url = loginRedirectUrl(new URL("http://localhost:3002/"), "/");
    expect(url.pathname).toBe("/login");
    expect(url.searchParams.get("next")).toBe("/");
  });
});
