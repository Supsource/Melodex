import { describe, expect, it } from "vitest";

import { getAuthCallbackUrl } from "../lib/auth-url";
import { hostUsesSharedAuthCookies } from "../lib/auth/cookie-options";
import { isSafePostLoginTarget, postLoginPath, resolvePostLoginTarget } from "../lib/auth/paths";
import { readPostLoginCookie, resolveCallbackNext } from "../lib/auth/post-login-cookie";
import { getPlaygroundLoginHref, getPlaygroundUrl } from "../lib/site-url";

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

  it("sends the Playground CTA through marketing login", () => {
    expect(getPlaygroundLoginHref()).toBe(`/login?next=${encodeURIComponent(getPlaygroundUrl())}`);
  });

  it("keeps Google OAuth redirectTo on /auth/callback without next", () => {
    expect(getAuthCallbackUrl()).toMatch(/\/auth\/callback$/);
    expect(getAuthCallbackUrl()).not.toContain("next=");
  });

  it("uses the post-login cookie when OAuth omits next", () => {
    expect(
      resolveCallbackNext(new URLSearchParams(), "https://playground.melodexstudio.com/")
    ).toBe("https://playground.melodexstudio.com/");
    expect(
      readPostLoginCookie(encodeURIComponent("https://playground.melodexstudio.com/"))
    ).toBe("https://playground.melodexstudio.com/");
    expect(resolveCallbackNext(new URLSearchParams({ next: "/app/usages" }), "https://evil.com/")).toBe(
      "/app/usages"
    );
    expect(resolveCallbackNext(new URLSearchParams(), "https://evil.com/")).toBe("/app");
  });

  it("rejects open redirects", () => {
    expect(isSafePostLoginTarget("https://evil.com/")).toBe(false);
    expect(isSafePostLoginTarget("https://playground.melodexstudio.com.evil.com/")).toBe(false);
    expect(resolvePostLoginTarget("https://evil.com/")).toBe("/app");
  });

  it("still accepts internal workspace paths", () => {
    expect(postLoginPath(new URLSearchParams({ next: "/app/usages" }))).toBe("/app/usages");
  });

  it("keeps a plan checkout path through login", () => {
    expect(postLoginPath(new URLSearchParams({ next: "/checkout?plan=creator" }))).toBe(
      "/checkout?plan=creator"
    );
    expect(resolveCallbackNext(new URLSearchParams(), "/checkout?plan=hobby")).toBe(
      "/checkout?plan=hobby"
    );
  });

  it("shares auth cookies on melodexstudio.com hosts", () => {
    expect(hostUsesSharedAuthCookies("playground.melodexstudio.com")).toBe(true);
    expect(hostUsesSharedAuthCookies("www.melodexstudio.com")).toBe(true);
    expect(hostUsesSharedAuthCookies("localhost:3000")).toBe(false);
  });
});
