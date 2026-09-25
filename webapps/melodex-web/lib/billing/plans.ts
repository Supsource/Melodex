export const PLAN_IDS = ["free", "hobby", "creator", "producer"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PAID_PLAN_IDS = ["hobby", "creator", "producer"] as const;

export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export type PlanCatalogEntry = {
  id: PlanId;
  label: string;
  priceUsd: number;
  generationLimit: number;
  midiGenerationLimit: number;
  editLimit: number;
  maxTracks: number | null;
};

export const PLAN_CATALOG: Record<PlanId, PlanCatalogEntry> = {
  free: { id: "free", label: "Free", priceUsd: 0, generationLimit: 2, midiGenerationLimit: 5, editLimit: 15, maxTracks: 8 },
  hobby: { id: "hobby", label: "Hobby", priceUsd: 20, generationLimit: 50, midiGenerationLimit: 100, editLimit: 500, maxTracks: 16 },
  creator: { id: "creator", label: "Creator", priceUsd: 45, generationLimit: 120, midiGenerationLimit: 300, editLimit: 1500, maxTracks: 32 },
  producer: { id: "producer", label: "Producer", priceUsd: 100, generationLimit: 250, midiGenerationLimit: 750, editLimit: 4000, maxTracks: 64 },
};

export const PLAN_PRICES_USD: Record<PaidPlanId, number> = {
  hobby: PLAN_CATALOG.hobby.priceUsd,
  creator: PLAN_CATALOG.creator.priceUsd,
  producer: PLAN_CATALOG.producer.priceUsd,
};

export const PLAN_LABELS: Record<PlanId, string> = {
  free: PLAN_CATALOG.free.label,
  hobby: PLAN_CATALOG.hobby.label,
  creator: PLAN_CATALOG.creator.label,
  producer: PLAN_CATALOG.producer.label,
};

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}

export function canonicalPlanId(value: unknown): PlanId | null {
  if (value === "label") {
    return "producer";
  }
  return isPlanId(value) ? value : null;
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
    case "producer":
      return "DODO_PRODUCT_PRODUCER_MONTHLY";
  }
}

export function getDodoProductId(planId: PaidPlanId): string {
  const envName = dodoProductEnvName(planId);
  const productId = process.env[envName]?.trim()
    || (planId === "producer" ? process.env.DODO_PRODUCT_LABEL_MONTHLY?.trim() : undefined);
  if (!productId) {
    throw new Error(`Missing ${envName}`);
  }
  return productId;
}

export function planIdFromDodoProductId(productId: string): PaidPlanId | null {
  const mapping: Array<[PaidPlanId, string | undefined]> = [
    ["hobby", process.env.DODO_PRODUCT_HOBBY_MONTHLY?.trim()],
    ["creator", process.env.DODO_PRODUCT_CREATOR_MONTHLY?.trim()],
    ["producer", process.env.DODO_PRODUCT_PRODUCER_MONTHLY?.trim()],
    ["producer", process.env.DODO_PRODUCT_LABEL_MONTHLY?.trim()],
  ];
  for (const [planId, envProductId] of mapping) {
    if (envProductId && envProductId === productId) {
      return planId;
    }
  }
  console.error("unmapped dodo product; subscription was not assigned a plan", productId);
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

export function formatUsedAllowance(used: number | null | undefined, limit: number): string {
  const limitLabel = limit.toLocaleString("en-US");
  if (typeof used !== "number") {
    return `— / ${limitLabel} used`;
  }
  return `${used.toLocaleString("en-US")} / ${limitLabel} used`;
}

export function planFeatureLines(planId: PlanId): string[] {
  const plan = PLAN_CATALOG[planId];
  return [
    `${plan.generationLimit.toLocaleString("en-US")} AI song generations`,
    `${plan.midiGenerationLimit.toLocaleString("en-US")} MIDI generations`,
    `${plan.editLimit.toLocaleString("en-US")} AI MIDI edits`,
    "Full DAW forever",
    "Unlimited projects",
    formatTrackCap(plan.maxTracks),
  ];
}
