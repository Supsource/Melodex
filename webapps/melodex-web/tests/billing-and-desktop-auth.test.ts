import { describe, expect, it } from "vitest";

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { postLoginPath } from "@/lib/auth/paths";
import { desktopHandoffHtml } from "@/lib/auth/desktop-handoff-html";
import {
  codeChallengeS256,
  generateDesktopAuthCode,
  hashDesktopAuthCode,
  verifyS256Challenge,
} from "@/lib/auth/pkce";
import { deriveEntitlementSnapshot } from "@/lib/billing/entitlements";
import { nextEntitlingSubscriptionId } from "@/lib/billing/entitling";
import { dodoCheckoutFailure, dodoEnvironment, isDodoNotFound } from "@/lib/billing/dodo";
import { metadataUserId, buildSyncAiUsagePeriodArgs } from "@/lib/billing/persist";
import { PLAN_CATALOG, getDodoProductId, isPaidPlanId, planFeatureLines, utcMonthBounds } from "@/lib/billing/plans";
import { decryptUtf8, encryptUtf8 } from "@/lib/crypto/aes-gcm";
import { bearerFromRequest, controlApiBaseUrl } from "@/lib/control-plane/url";

describe("plan ids", () => {
  it("accepts only internal paid plan ids", () => {
    expect(isPaidPlanId("hobby")).toBe(true);
    expect(isPaidPlanId("pdt_hobby")).toBe(false);
    expect(isPaidPlanId("melodex_hobby_monthly")).toBe(false);
  });

  it("matches the product catalog", () => {
    expect(PLAN_CATALOG.free).toMatchObject({ generationLimit: 2, midiGenerationLimit: 5, editLimit: 20, maxTracks: null, priceUsd: 0, commercialUse: false, priorityAi: false });
    expect(PLAN_CATALOG.hobby).toMatchObject({ generationLimit: 10, midiGenerationLimit: 30, editLimit: 100, maxTracks: null, priceUsd: 9, commercialUse: true, priorityAi: false });
    expect(PLAN_CATALOG.creator).toMatchObject({ generationLimit: 30, midiGenerationLimit: 100, editLimit: 200, maxTracks: null, priceUsd: 19, commercialUse: true, priorityAi: true });
    expect(PLAN_CATALOG.producer).toMatchObject({ generationLimit: 60, midiGenerationLimit: 200, editLimit: 500, maxTracks: null, priceUsd: 39, commercialUse: true, priorityAi: true });
    expect(planFeatureLines("free")).toEqual([
      "2 AI Audio Generations",
      "5 MIDI Generations",
      "20 AI MIDI Edits",
      "Full DAW",
      "Export",
    ]);
    expect(planFeatureLines("hobby")).toEqual([
      "10 AI Audio Generations",
      "30 MIDI Generations",
      "100 AI MIDI Edits",
      "Full DAW",
      "Export",
      "Commercial use",
    ]);
    expect(planFeatureLines("creator")).toEqual([
      "30 AI Audio Generations",
      "100 MIDI Generations",
      "200 AI MIDI Edits",
      "Full DAW",
      "Export",
      "Commercial use",
      "Priority AI",
    ]);
    expect(planFeatureLines("producer")).toEqual([
      "60 AI Audio Generations",
      "200 MIDI Generations",
      "500 AI MIDI Edits",
      "Full DAW",
      "Export",
      "Commercial use",
      "Priority AI",
    ]);
  });
});

describe("sync_ai_usage_period RPC args", () => {
  const userId = "11111111-1111-1111-1111-111111111111";
  const subId = "22222222-2222-2222-2222-222222222222";
  const now = new Date("2026-09-15T12:00:00.000Z");

  it("uses Free UTC calendar month when unpaid", () => {
    const bounds = utcMonthBounds(now);
    const args = buildSyncAiUsagePeriodArgs({
      userId,
      planId: "free",
      entitled: false,
      currentPeriodEnd: null,
      periodStart: null,
      subscriptionId: null,
      now,
    });
    expect(args).toMatchObject({
      p_user_id: userId,
      p_plan_id: "free",
      p_period_start: bounds.start.toISOString(),
      p_period_end: bounds.end.toISOString(),
      p_subscription_id: null,
    });
  });

  it("uses Dodo bounds and subscription id when paid", () => {
    const args = buildSyncAiUsagePeriodArgs({
      userId,
      planId: "hobby",
      entitled: true,
      currentPeriodEnd: "2026-10-01T00:00:00.000Z",
      periodStart: "2026-09-01T00:00:00.000Z",
      subscriptionId: subId,
      now,
    });
    expect(args).toMatchObject({
      p_user_id: userId,
      p_plan_id: "hobby",
      p_period_start: "2026-09-01T00:00:00.000Z",
      p_period_end: "2026-10-01T00:00:00.000Z",
      p_subscription_id: subId,
    });
  });
});

describe("entitlement derivation", () => {
  const now = new Date("2026-06-01T00:00:00.000Z");
  const future = "2026-07-01T00:00:00.000Z";
  const past = "2026-05-01T00:00:00.000Z";

  it("entitles active within period", () => {
    const snap = deriveEntitlementSnapshot(
      {
        planId: "hobby",
        dodoStatus: "active",
        cancelAtNextBillingDate: false,
        currentPeriodEnd: future,
      },
      now
    );
    expect(snap.entitled).toBe(true);
    expect(snap.planId).toBe("hobby");
    expect(snap.status).toBe("active");
    expect(snap.generationLimit).toBe(10);
    expect(snap.midiGenerationLimit).toBe(30);
    expect(snap.editLimit).toBe(100);
    expect(snap.maxTracks).toBeNull();
  });

  it("keeps entitlement while canceling within period", () => {
    const snap = deriveEntitlementSnapshot(
      {
        planId: "creator",
        dodoStatus: "cancelled",
        cancelAtNextBillingDate: true,
        currentPeriodEnd: future,
      },
      now
    );
    expect(snap.entitled).toBe(true);
    expect(snap.status).toBe("canceling");
  });

  it("drops entitlement after period end", () => {
    const snap = deriveEntitlementSnapshot(
      {
        planId: "producer",
        dodoStatus: "cancelled",
        cancelAtNextBillingDate: true,
        currentPeriodEnd: past,
      },
      now
    );
    expect(snap.entitled).toBe(false);
    expect(snap.planId).toBe("free");
    expect(snap.status).toBe("cancelled");
  });

  it("does not entitle past_due/on_hold", () => {
    const snap = deriveEntitlementSnapshot(
      {
        planId: "hobby",
        dodoStatus: "on_hold",
        cancelAtNextBillingDate: false,
        currentPeriodEnd: future,
      },
      now
    );
    expect(snap.entitled).toBe(false);
    expect(snap.status).toBe("past_due");
  });

  it("expires to free", () => {
    const snap = deriveEntitlementSnapshot(
      {
        planId: "hobby",
        dodoStatus: "expired",
        cancelAtNextBillingDate: false,
        currentPeriodEnd: past,
      },
      now
    );
    expect(snap.planId).toBe("free");
    expect(snap.status).toBe("expired");
  });
});

describe("one entitling subscription", () => {
  it("collapses two active events to the incoming subscription", () => {
    expect(nextEntitlingSubscriptionId("sub_a", "sub_b", true)).toBe("sub_b");
  });

  it("clears entitlement when the entitling subscription expires", () => {
    expect(nextEntitlingSubscriptionId("sub_a", "sub_a", false)).toBeNull();
  });
});

describe("user mapping", () => {
  it("maps metadata user id and rejects email-shaped values", () => {
    expect(
      metadataUserId({
        melodex_user_id: "11111111-1111-4111-8111-111111111111",
      })
    ).toBe("11111111-1111-4111-8111-111111111111");
    expect(metadataUserId({ melodex_user_id: "user@example.com" })).toBeNull();
  });
});

describe("desktop auth crypto", () => {
  it("binds PKCE verifier to challenge", () => {
    const verifier = "abcdefghijklmnopqrstuvwxyz0123456789ABCD";
    const challenge = codeChallengeS256(verifier);
    expect(verifyS256Challenge(verifier, challenge)).toBe(true);
    expect(verifyS256Challenge("wrong-verifier-wrong-verifier-wrong", challenge)).toBe(false);
  });

  it("hashes codes and encrypts tokens without putting jwt in the code", () => {
    const code = generateDesktopAuthCode();
    expect(code.includes(".")).toBe(false);
    expect(hashDesktopAuthCode(code)).toHaveLength(64);
    const secret = "test-desktop-encryption-key";
    const cipher = encryptUtf8(JSON.stringify({ access_token: "aaa.bbb.ccc" }), secret);
    expect(cipher).not.toContain("aaa.bbb.ccc");
    expect(JSON.parse(decryptUtf8(cipher, secret)).access_token).toBe("aaa.bbb.ccc");
  });
});

describe("desktop login paths", () => {
  it("never uses melodex:// as a website next path", () => {
    const params = new URLSearchParams({
      desktop: "1",
      code_challenge: "abcdefghijklmnopqrstuvwxyz0123456789ABCD",
      next: "melodex://auth?token=abc.def.ghi",
    });
    const path = postLoginPath(params);
    expect(path.startsWith("/auth/desktop/complete")).toBe(true);
    expect(path).not.toContain("token=");
    expect(path).not.toContain("melodex://");
  });

  it("treats source=melodex-desktop as a desktop login", () => {
    const params = new URLSearchParams({
      source: "melodex-desktop",
      code_challenge: "abcdefghijklmnopqrstuvwxyz0123456789ABCD",
    });
    expect(postLoginPath(params).startsWith("/auth/desktop/complete")).toBe(true);
  });

  it("offers a localhost fallback so unpackaged Electron can finish sign-in", () => {
    const html = desktopHandoffHtml("opaque-desktop-code");
    expect(html).toContain("melodex://auth?code=opaque-desktop-code");
    expect(html).toContain("http://127.0.0.1:47821/melodex-auth?code=opaque-desktop-code");
    expect(html).toContain("Open Melodex Studio");
  });
});

describe("control-plane URL", () => {
  it("defaults to local Go API", () => {
    expect(controlApiBaseUrl({})).toBe("http://127.0.0.1:18080");
  });

  it("reads MELODEX_API_URL", () => {
    expect(controlApiBaseUrl({ MELODEX_API_URL: "https://api.example.test/" })).toBe(
      "https://api.example.test"
    );
  });

  it("extracts bearer tokens without logging", () => {
    const request = new Request("http://localhost/api/me/entitlements", {
      headers: { authorization: "Bearer abc.def.ghi" },
    });
    expect(bearerFromRequest(request)).toBe("abc.def.ghi");
    expect(bearerFromRequest(new Request("http://localhost"))).toBeNull();
  });
});

describe("Dodo webhook", () => {
  it("keeps the Next.js webhook writer in the repo", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const webhook = join(here, "../app/api/webhooks/dodo/route.ts");
    expect(existsSync(webhook)).toBe(true);
  });
});

describe("Dodo environment and checkout errors", () => {
  it("treats live aliases as live_mode", () => {
    expect(dodoEnvironment("live_mode")).toBe("live_mode");
    expect(dodoEnvironment("LIVE")).toBe("live_mode");
    expect(dodoEnvironment(" production ")).toBe("live_mode");
    expect(dodoEnvironment("test_mode")).toBe("test_mode");
    expect(dodoEnvironment(undefined)).toBe("test_mode");
    expect(dodoEnvironment("staging")).toBe("test_mode");
  });

  it("maps product-missing 422 to an environment mismatch", () => {
    const err = Object.assign(new Error("422 Product pdt_example does not exist"), { status: 422 });
    expect(dodoCheckoutFailure(err)).toMatchObject({
      status: 422,
      error: expect.stringContaining("live_mode"),
    });
    expect(dodoCheckoutFailure(err).error.toLowerCase()).not.toContain("pdt_");
  });

  it("treats 404 as not found", () => {
    expect(isDodoNotFound(Object.assign(new Error("not found"), { status: 404 }))).toBe(true);
    expect(isDodoNotFound(Object.assign(new Error("422 Product missing"), { status: 422 }))).toBe(false);
  });

  it("throws when a paid product env var is missing", () => {
    const previous = process.env.DODO_PRODUCT_CREATOR_MONTHLY;
    delete process.env.DODO_PRODUCT_CREATOR_MONTHLY;
    try {
      expect(() => getDodoProductId("creator")).toThrow(/Missing DODO_PRODUCT_CREATOR_MONTHLY/);
    } finally {
      if (previous === undefined) {
        delete process.env.DODO_PRODUCT_CREATOR_MONTHLY;
      } else {
        process.env.DODO_PRODUCT_CREATOR_MONTHLY = previous;
      }
    }
  });
});

