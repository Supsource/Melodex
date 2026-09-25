import { PLAN_CATALOG, type PlanId } from "./plans";

export const BILLING_STATUSES = [
  "none",
  "active",
  "canceling",
  "past_due",
  "expired",
  "cancelled",
] as const;

export type BillingStatus = (typeof BILLING_STATUSES)[number];

export type EntitlementSnapshot = {
  planId: PlanId;
  entitled: boolean;
  status: BillingStatus;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  monthlyCredits?: number;
  creditsAvailable?: number;
  creditsReserved?: number;
  generationLimit?: number;
  midiGenerationLimit?: number;
  editLimit?: number;
  maxTracks?: number | null;
  generationsUsed?: number;
  generationsRemaining?: number;
  generationsReserved?: number;
  midiGenerationsUsed?: number;
  midiGenerationsRemaining?: number;
  midiGenerationsReserved?: number;
  editsUsed?: number;
  editsRemaining?: number;
  editsReserved?: number;
};

export const FREE_ENTITLEMENT: EntitlementSnapshot = {
  planId: "free",
  entitled: false,
  status: "none",
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  generationLimit: PLAN_CATALOG.free.generationLimit,
  midiGenerationLimit: PLAN_CATALOG.free.midiGenerationLimit,
  editLimit: PLAN_CATALOG.free.editLimit,
  maxTracks: PLAN_CATALOG.free.maxTracks,
};

export type DodoSubscriptionStatus =
  | "pending"
  | "active"
  | "on_hold"
  | "paused"
  | "cancelled"
  | "failed"
  | "expired";

export type SubscriptionEntitlementInput = {
  planId: PlanId | null;
  dodoStatus: DodoSubscriptionStatus;
  cancelAtNextBillingDate: boolean;
  currentPeriodEnd: string | null;
};

function periodStillOpen(periodEnd: string | null, now: Date): boolean {
  if (!periodEnd) {
    return false;
  }
  const end = Date.parse(periodEnd);
  if (Number.isNaN(end)) {
    return false;
  }
  return end > now.getTime();
}

export function applyCatalogLimits(snapshot: EntitlementSnapshot): EntitlementSnapshot {
  const plan = PLAN_CATALOG[snapshot.planId] ?? PLAN_CATALOG.free;
  return {
    ...snapshot,
    generationLimit: plan.generationLimit,
    midiGenerationLimit: plan.midiGenerationLimit,
    editLimit: plan.editLimit,
    maxTracks: plan.maxTracks,
  };
}

export function deriveEntitlementSnapshot(
  input: SubscriptionEntitlementInput | null,
  now: Date = new Date()
): EntitlementSnapshot {
  return applyCatalogLimits(deriveEntitlementSnapshotUnchecked(input, now));
}

function deriveEntitlementSnapshotUnchecked(
  input: SubscriptionEntitlementInput | null,
  now: Date
): EntitlementSnapshot {
  if (!input || !input.planId || input.planId === "free") {
    return { ...FREE_ENTITLEMENT };
  }

  if (input.dodoStatus === "on_hold" || input.dodoStatus === "paused" || input.dodoStatus === "failed") {
    return {
      planId: "free",
      entitled: false,
      status: "past_due",
      currentPeriodEnd: input.currentPeriodEnd,
      cancelAtPeriodEnd: input.cancelAtNextBillingDate,
    };
  }

  if (input.dodoStatus === "expired") {
    return {
      planId: "free",
      entitled: false,
      status: "expired",
      currentPeriodEnd: input.currentPeriodEnd,
      cancelAtPeriodEnd: false,
    };
  }

  if (input.dodoStatus === "pending") {
    return { ...FREE_ENTITLEMENT };
  }

  const withinPeriod = periodStillOpen(input.currentPeriodEnd, now);

  if (input.dodoStatus === "cancelled") {
    if (withinPeriod) {
      return {
        planId: input.planId,
        entitled: true,
        status: "canceling",
        currentPeriodEnd: input.currentPeriodEnd,
        cancelAtPeriodEnd: true,
      };
    }
    return {
      planId: "free",
      entitled: false,
      status: "cancelled",
      currentPeriodEnd: input.currentPeriodEnd,
      cancelAtPeriodEnd: true,
    };
  }

  if (input.dodoStatus === "active") {
    if (!withinPeriod) {
      return {
        planId: "free",
        entitled: false,
        status: "expired",
        currentPeriodEnd: input.currentPeriodEnd,
        cancelAtPeriodEnd: input.cancelAtNextBillingDate,
      };
    }
    if (input.cancelAtNextBillingDate) {
      return {
        planId: input.planId,
        entitled: true,
        status: "canceling",
        currentPeriodEnd: input.currentPeriodEnd,
        cancelAtPeriodEnd: true,
      };
    }
    return {
      planId: input.planId,
      entitled: true,
      status: "active",
      currentPeriodEnd: input.currentPeriodEnd,
      cancelAtPeriodEnd: false,
    };
  }

  return { ...FREE_ENTITLEMENT };
}
