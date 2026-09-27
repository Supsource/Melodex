export const PLAN_IDS = ["free", "hobby", "creator", "producer"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PAID_PLAN_IDS = ["hobby", "creator", "producer"] as const;

export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export type PlanCatalogEntry = {
  id: PlanId;
  label: string;
  priceUsd: number;
  /** AI Audio Generations per period. Stored as generation / song. */
  generationLimit: number;
  midiGenerationLimit: number;
  editLimit: number;
  maxTracks: number | null;
  commercialUse: boolean;
  priorityAi: boolean;
};

export const PLAN_CATALOG: Record<PlanId, PlanCatalogEntry> = {
  free: {
    id: "free",
    label: "Free",
    priceUsd: 0,
    generationLimit: 2,
    midiGenerationLimit: 5,
    editLimit: 20,
    maxTracks: null,
    commercialUse: false,
    priorityAi: false,
  },
  hobby: {
    id: "hobby",
    label: "Hobby",
    priceUsd: 9,
    generationLimit: 10,
    midiGenerationLimit: 30,
    editLimit: 100,
    maxTracks: null,
    commercialUse: true,
    priorityAi: false,
  },
  creator: {
    id: "creator",
    label: "Creator",
    priceUsd: 19,
    generationLimit: 30,
    midiGenerationLimit: 100,
    editLimit: 200,
    maxTracks: null,
    commercialUse: true,
    priorityAi: true,
  },
  producer: {
    id: "producer",
    label: "Producer",
    priceUsd: 39,
    generationLimit: 60,
    midiGenerationLimit: 200,
    editLimit: 500,
    maxTracks: null,
    commercialUse: true,
    priorityAi: true,
  },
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

export const USAGE_TYPE_IDS = ["audio_generations", "midi_generations", "midi_edits"] as const;

export type UsageTypeId = (typeof USAGE_TYPE_IDS)[number];

export const USAGE_TYPE_LABELS: Record<UsageTypeId, string> = {
  audio_generations: "AI Audio Generations",
  midi_generations: "MIDI Generations",
  midi_edits: "AI MIDI Edits",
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

export type UsageMeter = "song" | "midi" | "edit";

export function usageTypeForMeter(meter: UsageMeter | "generation"): UsageTypeId {
  if (meter === "midi") {
    return "midi_generations";
  }
  if (meter === "edit") {
    return "midi_edits";
  }
  return "audio_generations";
}

export function usageTypeLabel(meter: UsageMeter | "generation" | UsageTypeId | string): string {
  if (meter === "audio_generations" || meter === "midi_generations" || meter === "midi_edits") {
    return USAGE_TYPE_LABELS[meter];
  }
  if (meter === "midi" || meter === "edit" || meter === "song" || meter === "generation") {
    return USAGE_TYPE_LABELS[usageTypeForMeter(meter)];
  }
  return meter;
}

export function planFeatureLines(planId: PlanId): string[] {
  const plan = PLAN_CATALOG[planId];
  const lines = [
    `${plan.generationLimit.toLocaleString("en-US")} AI Audio Generations`,
    `${plan.midiGenerationLimit.toLocaleString("en-US")} MIDI Generations`,
    `${plan.editLimit.toLocaleString("en-US")} AI MIDI Edits`,
    "Full DAW",
    "Export",
  ];
  if (plan.commercialUse) {
    lines.push("Commercial use");
  }
  if (plan.priorityAi) {
    lines.push("Priority AI");
  }
  return lines;
}
