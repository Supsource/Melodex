import { describe, expect, it } from "vitest";

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { postLoginPath } from "@/lib/auth/paths";
import {
  codeChallengeS256,
  generateDesktopAuthCode,
  hashDesktopAuthCode,
  verifyS256Challenge,
} from "@/lib/auth/pkce";
import { deriveEntitlementSnapshot } from "@/lib/billing/entitlements";
import { nextEntitlingSubscriptionId } from "@/lib/billing/entitling";
import { metadataUserId } from "@/lib/billing/persist";
import { isPaidPlanId } from "@/lib/billing/plans";
import { decryptUtf8, encryptUtf8 } from "@/lib/crypto/aes-gcm";
import { bearerFromRequest, controlApiBaseUrl } from "@/lib/control-plane/url";

describe("plan ids", () => {
  it("accepts only internal paid plan ids", () => {
    expect(isPaidPlanId("hobby")).toBe(true);
    expect(isPaidPlanId("pdt_hobby")).toBe(false);
    expect(isPaidPlanId("melodex_hobby_monthly")).toBe(false);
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
        planId: "label",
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
