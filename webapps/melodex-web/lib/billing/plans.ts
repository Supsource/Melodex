export const PLAN_IDS = ["free", "hobby", "creator", "label"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PAID_PLAN_IDS = ["hobby", "creator", "label"] as const;

export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export type PlanCatalogEntry = {
  id: PlanId;
  label: string;
  priceUsd: number;
  generationLimit: number;
  editLimit: number;
  maxTracks: number | null;
};

export const PLAN_CATALOG: Record<PlanId, PlanCatalogEntry> = {
  free: { id: "free", label: "Free", priceUsd: 0, generationLimit: 10, editLimit: 30, maxTracks: 8 },
  hobby: { id: "hobby", label: "Hobby", priceUsd: 15, generationLimit: 50, editLimit: 100, maxTracks: 15 },
  creator: { id: "creator", label: "Creator", priceUsd: 35, generationLimit: 200, editLimit: 500, maxTracks: null },
  label: { id: "label", label: "Label", priceUsd: 80, generationLimit: 800, editLimit: 1500, maxTracks: null },
};

export const PLAN_PRICES_USD: Record<PaidPlanId, number> = {
  hobby: PLAN_CATALOG.hobby.priceUsd,
  creator: PLAN_CATALOG.creator.priceUsd,
  label: PLAN_CATALOG.label.priceUsd,
};

export const PLAN_LABELS: Record<PlanId, string> = {
  free: PLAN_CATALOG.free.label,
  hobby: PLAN_CATALOG.hobby.label,
  creator: PLAN_CATALOG.creator.label,
  label: PLAN_CATALOG.label.label,
};

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}

export function isPaidPlanId(value: unknown): value is PaidPlanId {
  return typeof value === "string" && (PAID_PLAN_IDS as readonly string[]).includes(value);
}

export function dodoProductEnvName(planId: PaidPlanId): string {
  switch (planId) {
    case "hobby":
      return "DODO_PRODUCT_HOBBY_MONTHLY";
    case "creator":
      return "DODO_PRODUCT_CREATOR_MONTHLY";
    case "label":
      return "DODO_PRODUCT_LABEL_MONTHLY";
  }
}

export function getDodoProductId(planId: PaidPlanId): string {
  const envName = dodoProductEnvName(planId);
  const productId = process.env[envName]?.trim();
  if (!productId) {
    throw new Error(`Missing ${envName}`);
  }
  return productId;
}

export function planIdFromDodoProductId(productId: string): PaidPlanId | null {
  const mapping: Array<[PaidPlanId, string | undefined]> = [
    ["hobby", process.env.DODO_PRODUCT_HOBBY_MONTHLY?.trim()],
    ["creator", process.env.DODO_PRODUCT_CREATOR_MONTHLY?.trim()],
    ["label", process.env.DODO_PRODUCT_LABEL_MONTHLY?.trim()],
  ];
  for (const [planId, envProductId] of mapping) {
    if (envProductId && envProductId === productId) {
      return planId;
    }
  }
  return null;
}

export function utcMonthBounds(now: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, end };
}

export function formatTrackCap(maxTracks: number | null): string {
  return maxTracks === null ? "Unlimited tracks" : `${maxTracks} tracks`;
}

export function trackCapFor(planId: PlanId | undefined, maxTracks?: number | null): number | null {
  if (typeof maxTracks === "number" || maxTracks === null) {
    return maxTracks;
  }
  return PLAN_CATALOG[planId && isPlanId(planId) ? planId : "free"].maxTracks;
}

export function formatMeterFraction(remaining: number | null | undefined, limit: number): string {
  const limitLabel = limit.toLocaleString("en-US");
  if (typeof remaining !== "number") {
    return `— / ${limitLabel}`;
  }
  return `${remaining.toLocaleString("en-US")} / ${limitLabel}`;
}

export function planFeatureLines(planId: PlanId): string[] {
  const plan = PLAN_CATALOG[planId];
  return [
    `${plan.generationLimit.toLocaleString("en-US")} generations`,
    `${plan.editLimit.toLocaleString("en-US")} edits`,
    "Full DAW forever",
    "Unlimited projects",
    formatTrackCap(plan.maxTracks),
  ];
}
