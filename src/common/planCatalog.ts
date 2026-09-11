export const PLAN_IDS = ['free', 'hobby', 'creator', 'label'] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PAID_PLAN_IDS = ['hobby', 'creator', 'label'] as const;

export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export type PlanCatalogEntry = {
  id: PlanId;
  label: string;
  priceUsd: number;
  generationLimit: number;
  editLimit: number;
  maxTracks: number | null;
  headline: string;
};

export const PLAN_CATALOG: Record<PlanId, PlanCatalogEntry> = {
  free: {
    id: 'free',
    label: 'Free',
    priceUsd: 0,
    generationLimit: 10,
    editLimit: 30,
    maxTracks: 8,
    headline: 'Full DAW forever'
  },
  hobby: {
    id: 'hobby',
    label: 'Hobby',
    priceUsd: 15,
    generationLimit: 50,
    editLimit: 100,
    maxTracks: 15,
    headline: 'Full DAW forever'
  },
  creator: {
    id: 'creator',
    label: 'Creator',
    priceUsd: 35,
    generationLimit: 200,
    editLimit: 500,
    maxTracks: null,
    headline: 'Full DAW forever'
  },
  label: {
    id: 'label',
    label: 'Label',
    priceUsd: 80,
    generationLimit: 800,
    editLimit: 1500,
    maxTracks: null,
    headline: 'Full DAW forever'
  }
};

export const PLAN_LABELS: Record<PlanId, string> = {
  free: PLAN_CATALOG.free.label,
  hobby: PLAN_CATALOG.hobby.label,
  creator: PLAN_CATALOG.creator.label,
  label: PLAN_CATALOG.label.label
};

export const PLAN_PRICES_USD: Record<PaidPlanId, number> = {
  hobby: PLAN_CATALOG.hobby.priceUsd,
  creator: PLAN_CATALOG.creator.priceUsd,
  label: PLAN_CATALOG.label.priceUsd
};

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && (PLAN_IDS as readonly string[]).includes(value);
}

export function isPaidPlanId(value: unknown): value is PaidPlanId {
  return typeof value === 'string' && (PAID_PLAN_IDS as readonly string[]).includes(value);
}

export function utcMonthBounds(now: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, end };
}

export function formatTrackCap(maxTracks: number | null): string {
  return maxTracks === null ? 'Unlimited tracks' : `${maxTracks} tracks`;
}

export function trackCapFor(planId: PlanId | undefined, maxTracks?: number | null): number | null {
  if (typeof maxTracks === 'number' || maxTracks === null) {
    return maxTracks;
  }
  return PLAN_CATALOG[planId && isPlanId(planId) ? planId : 'free'].maxTracks;
}

export type UsageMeterView = {
  planId: PlanId;
  generationLimit: number;
  editLimit: number;
  generationsRemaining: number | null;
  editsRemaining: number | null;
  maxTracks: number | null;
  periodEnd: string | null;
};

export function usageMeterView(entitlement: {
  planId?: PlanId;
  generationLimit?: number;
  editLimit?: number;
  generationsRemaining?: number;
  editsRemaining?: number;
  maxTracks?: number | null;
  currentPeriodEnd?: string | null;
} | null | undefined): UsageMeterView {
  const planId = entitlement?.planId && isPlanId(entitlement.planId) ? entitlement.planId : 'free';
  const catalog = PLAN_CATALOG[planId];
  return {
    planId,
    generationLimit: entitlement?.generationLimit ?? catalog.generationLimit,
    editLimit: entitlement?.editLimit ?? catalog.editLimit,
    generationsRemaining:
      typeof entitlement?.generationsRemaining === 'number' ? entitlement.generationsRemaining : null,
    editsRemaining: typeof entitlement?.editsRemaining === 'number' ? entitlement.editsRemaining : null,
    maxTracks: trackCapFor(planId, entitlement?.maxTracks),
    periodEnd: entitlement?.currentPeriodEnd ?? null
  };
}

export function formatMeterFraction(remaining: number | null, limit: number): string {
  const limitLabel = limit.toLocaleString('en-US');
  if (remaining === null) {
    return `—/${limitLabel}`;
  }
  return `${remaining.toLocaleString('en-US')}/${limitLabel}`;
}

export function capProjectTracks<T extends { tracks: unknown[] }>(
  previous: T | null | undefined,
  next: T,
  maxTracks: number | null
): T {
  if (typeof maxTracks !== 'number' || next.tracks.length <= maxTracks) {
    return next;
  }
  const previousCount = previous?.tracks.length ?? 0;
  if (previousCount >= next.tracks.length) {
    return next;
  }
  const keep = previousCount > maxTracks ? previousCount : maxTracks;
  if (next.tracks.length <= keep) {
    return next;
  }
  return { ...next, tracks: next.tracks.slice(0, keep) };
}
