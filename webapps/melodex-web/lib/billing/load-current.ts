import { getCookieUser } from "@/lib/auth/request-user";
import { FREE_ENTITLEMENT, type EntitlementSnapshot } from "@/lib/billing/entitlements";
import { getEntitlementForUser } from "@/lib/billing/persist";
import { controlFetch } from "@/lib/control-plane/client";

function parseSnapshot(raw: unknown): EntitlementSnapshot | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const row = raw as Record<string, unknown>;
  if (typeof row.planId !== "string") {
    return null;
  }
  const period = row.currentPeriodEnd;
  const snapshot: EntitlementSnapshot = {
    planId: row.planId as EntitlementSnapshot["planId"],
    entitled: Boolean(row.entitled),
    status: (typeof row.status === "string" ? row.status : "none") as EntitlementSnapshot["status"],
    currentPeriodEnd: typeof period === "string" ? period : null,
    cancelAtPeriodEnd: Boolean(row.cancelAtPeriodEnd),
  };
  if (typeof row.monthlyCredits === "number") {
    snapshot.monthlyCredits = row.monthlyCredits;
  }
  if (typeof row.creditsAvailable === "number") {
    snapshot.creditsAvailable = row.creditsAvailable;
  }
  if (typeof row.creditsReserved === "number") {
    snapshot.creditsReserved = row.creditsReserved;
  }
  if (typeof row.generationLimit === "number") {
    snapshot.generationLimit = row.generationLimit;
  }
  if (typeof row.midiGenerationLimit === "number") {
    snapshot.midiGenerationLimit = row.midiGenerationLimit;
  }
  if (typeof row.editLimit === "number") {
    snapshot.editLimit = row.editLimit;
  }
  if (typeof row.maxTracks === "number" || row.maxTracks === null) {
    snapshot.maxTracks = row.maxTracks as number | null;
  }
  if (typeof row.generationsUsed === "number") {
    snapshot.generationsUsed = row.generationsUsed;
  }
  if (typeof row.generationsRemaining === "number") {
    snapshot.generationsRemaining = row.generationsRemaining;
  }
  if (typeof row.generationsReserved === "number") {
    snapshot.generationsReserved = row.generationsReserved;
  }
  if (typeof row.midiGenerationsUsed === "number") {
    snapshot.midiGenerationsUsed = row.midiGenerationsUsed;
  }
  if (typeof row.midiGenerationsRemaining === "number") {
    snapshot.midiGenerationsRemaining = row.midiGenerationsRemaining;
  }
  if (typeof row.midiGenerationsReserved === "number") {
    snapshot.midiGenerationsReserved = row.midiGenerationsReserved;
  }
  if (typeof row.editsUsed === "number") {
    snapshot.editsUsed = row.editsUsed;
  }
  if (typeof row.editsRemaining === "number") {
    snapshot.editsRemaining = row.editsRemaining;
  }
  if (typeof row.editsReserved === "number") {
    snapshot.editsReserved = row.editsReserved;
  }
  return snapshot;
}

export async function loadCurrentEntitlement(): Promise<EntitlementSnapshot> {
  const user = await getCookieUser();
  if (!user) {
    return { ...FREE_ENTITLEMENT };
  }

  try {
    const response = await controlFetch("/v1/me/entitlements");
    if (response.ok) {
      const snapshot = parseSnapshot(await response.json());
      if (snapshot) {
        return snapshot;
      }
    }
  } catch {
    /* Go unavailable — fall back to existing billing tables */
  }

  return getEntitlementForUser(user.id);
}
