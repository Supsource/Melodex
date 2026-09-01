export const PLAN_IDS = ["free", "hobby", "creator", "label"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PAID_PLAN_IDS = ["hobby", "creator", "label"] as const;

export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export const PLAN_PRICES_USD: Record<PaidPlanId, number> = {
  hobby: 15,
  creator: 35,
  label: 80,
};

export const PLAN_LABELS: Record<PlanId, string> = {
  free: "Free",
  hobby: "Hobby",
  creator: "Creator",
  label: "Label",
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
