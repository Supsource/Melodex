import { describe, expect, it } from "vitest";

import { hostUsesSharedAuthCookies } from "../lib/auth/cookie-options";
import { isSafePostLoginTarget, postLoginPath, resolvePostLoginTarget } from "../lib/auth/paths";

describe("post-login playground return", () => {
  it("allows the playground origin after marketing login", () => {
    expect(isSafePostLoginTarget("https://playground.melodexstudio.com/")).toBe(true);
    expect(resolvePostLoginTarget("https://playground.melodexstudio.com/")).toBe(
      "https://playground.melodexstudio.com/"
    );
    expect(postLoginPath(new URLSearchParams({ next: "https://playground.melodexstudio.com/" }))).toBe(
      "https://playground.melodexstudio.com/"
    );
  });

  it("rejects open redirects", () => {
    expect(isSafePostLoginTarget("https://evil.com/")).toBe(false);
    expect(isSafePostLoginTarget("https://playground.melodexstudio.com.evil.com/")).toBe(false);
    expect(resolvePostLoginTarget("https://evil.com/")).toBe("/app");
  });

  it("still accepts internal workspace paths", () => {
    expect(postLoginPath(new URLSearchParams({ next: "/app/usages" }))).toBe("/app/usages");
  });

  it("shares auth cookies on melodexstudio.com hosts", () => {
    expect(hostUsesSharedAuthCookies("playground.melodexstudio.com")).toBe(true);
    expect(hostUsesSharedAuthCookies("www.melodexstudio.com")).toBe(true);
    expect(hostUsesSharedAuthCookies("localhost:3000")).toBe(false);
  });
});
