export const PLAN_IDS = ['free', 'hobby', 'creator', 'producer'] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const PAID_PLAN_IDS = ['hobby', 'creator', 'producer'] as const;

export type PaidPlanId = (typeof PAID_PLAN_IDS)[number];

export type PlanCatalogEntry = {
  id: PlanId;
  label: string;
  priceUsd: number;
  /** AI Audio Generations per period. Stored as generation / song. */
  generationLimit: number;
  /** MIDI generations per period. */
  midiGenerationLimit: number;
  /** AI MIDI edits per period. */
  editLimit: number;
  maxTracks: number | null;
  commercialUse: boolean;
  priorityAi: boolean;
  headline: string;
};

export const PLAN_CATALOG: Record<PlanId, PlanCatalogEntry> = {
  free: {
    id: 'free',
    label: 'Free',
    priceUsd: 0,
    generationLimit: 2,
    midiGenerationLimit: 5,
    editLimit: 20,
    maxTracks: null,
    commercialUse: false,
    priorityAi: false,
    headline: 'Full DAW'
  },
  hobby: {
    id: 'hobby',
    label: 'Hobby',
    priceUsd: 9,
    generationLimit: 10,
    midiGenerationLimit: 30,
    editLimit: 100,
    maxTracks: null,
    commercialUse: true,
    priorityAi: false,
    headline: 'Full DAW'
  },
  creator: {
    id: 'creator',
    label: 'Creator',
    priceUsd: 19,
    generationLimit: 30,
    midiGenerationLimit: 100,
    editLimit: 200,
    maxTracks: null,
    commercialUse: true,
    priorityAi: true,
    headline: 'Full DAW'
  },
  producer: {
    id: 'producer',
    label: 'Producer',
    priceUsd: 39,
    generationLimit: 60,
    midiGenerationLimit: 200,
    editLimit: 500,
    maxTracks: null,
    commercialUse: true,
    priorityAi: true,
    headline: 'Full DAW'
  }
};

export const PLAN_LABELS: Record<PlanId, string> = {
  free: PLAN_CATALOG.free.label,
  hobby: PLAN_CATALOG.hobby.label,
  creator: PLAN_CATALOG.creator.label,
  producer: PLAN_CATALOG.producer.label
};

export const PLAN_PRICES_USD: Record<PaidPlanId, number> = {
  hobby: PLAN_CATALOG.hobby.priceUsd,
  creator: PLAN_CATALOG.creator.priceUsd,
  producer: PLAN_CATALOG.producer.priceUsd
};

export const USAGE_TYPE_IDS = ['audio_generations', 'midi_generations', 'midi_edits'] as const;

export type UsageTypeId = (typeof USAGE_TYPE_IDS)[number];

export const USAGE_TYPE_LABELS: Record<UsageTypeId, string> = {
  audio_generations: 'AI Audio Generations',
  midi_generations: 'MIDI Generations',
  midi_edits: 'AI MIDI Edits'
};

export function canonicalPlanId(value: string): PlanId | null {
  if (value === 'label') {
    return 'producer';
  }
  return isPlanId(value) ? value : null;
}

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

export type UsageMeter = 'song' | 'midi' | 'edit';

export function usageTypeForMeter(meter: UsageMeter | 'generation'): UsageTypeId {
  if (meter === 'midi') {
    return 'midi_generations';
  }
  if (meter === 'edit') {
    return 'midi_edits';
  }
  return 'audio_generations';
}

export function usageTypeLabel(meter: UsageMeter | 'generation' | UsageTypeId): string {
  if (meter === 'audio_generations' || meter === 'midi_generations' || meter === 'midi_edits') {
    return USAGE_TYPE_LABELS[meter];
  }
  return USAGE_TYPE_LABELS[usageTypeForMeter(meter)];
}

export function planFeatureLines(planId: PlanId): string[] {
  const plan = PLAN_CATALOG[planId];
  const lines = [
    `${plan.generationLimit.toLocaleString('en-US')} AI Audio Generations`,
    `${plan.midiGenerationLimit.toLocaleString('en-US')} MIDI Generations`,
    `${plan.editLimit.toLocaleString('en-US')} AI MIDI Edits`,
    'Full DAW',
    'Export'
  ];
  if (plan.commercialUse) {
    lines.push('Commercial use');
  }
  if (plan.priorityAi) {
    lines.push('Priority AI');
  }
  return lines;
}

export type UsageMeterView = {
  planId: PlanId;
  generationLimit: number;
  midiGenerationLimit: number;
  editLimit: number;
  generationsUsed: number | null;
  midiGenerationsUsed: number | null;
  editsUsed: number | null;
  generationsRemaining: number | null;
  midiGenerationsRemaining: number | null;
  editsRemaining: number | null;
  maxTracks: number | null;
  periodEnd: string | null;
};

function usedFrom(used: number | undefined, remaining: number | undefined, limit: number): number | null {
  if (typeof used === 'number') {
    return Math.max(0, used);
  }
  if (typeof remaining === 'number') {
    return Math.max(0, limit - remaining);
  }
  return null;
}

export function usageMeterView(entitlement: {
  planId?: PlanId | string;
  generationLimit?: number;
  midiGenerationLimit?: number;
  editLimit?: number;
  generationsUsed?: number;
  midiGenerationsUsed?: number;
  editsUsed?: number;
  generationsRemaining?: number;
  midiGenerationsRemaining?: number;
  editsRemaining?: number;
  maxTracks?: number | null;
  currentPeriodEnd?: string | null;
} | null | undefined): UsageMeterView {
  const rawPlan = typeof entitlement?.planId === 'string' ? canonicalPlanId(entitlement.planId) : null;
  const planId = rawPlan ?? 'free';
  const catalog = PLAN_CATALOG[planId];
  const generationLimit = entitlement?.generationLimit ?? catalog.generationLimit;
  const midiGenerationLimit = entitlement?.midiGenerationLimit ?? catalog.midiGenerationLimit;
  const editLimit = entitlement?.editLimit ?? catalog.editLimit;
  return {
    planId,
    generationLimit,
    midiGenerationLimit,
    editLimit,
    generationsUsed: usedFrom(entitlement?.generationsUsed, entitlement?.generationsRemaining, generationLimit),
    midiGenerationsUsed: usedFrom(entitlement?.midiGenerationsUsed, entitlement?.midiGenerationsRemaining, midiGenerationLimit),
    editsUsed: usedFrom(entitlement?.editsUsed, entitlement?.editsRemaining, editLimit),
    generationsRemaining:
      typeof entitlement?.generationsRemaining === 'number' ? entitlement.generationsRemaining : null,
    midiGenerationsRemaining:
      typeof entitlement?.midiGenerationsRemaining === 'number' ? entitlement.midiGenerationsRemaining : null,
    editsRemaining: typeof entitlement?.editsRemaining === 'number' ? entitlement.editsRemaining : null,
    maxTracks: trackCapFor(planId, entitlement?.maxTracks),
    periodEnd: entitlement?.currentPeriodEnd ?? null
  };
}

export function formatUsedAllowance(used: number | null, limit: number): string {
  const limitLabel = limit.toLocaleString('en-US');
  if (used === null) {
    return `— / ${limitLabel} used`;
  }
  return `${used.toLocaleString('en-US')} / ${limitLabel} used`;
}

export function allowanceExhaustedMessage(meter: UsageMeter, _limit?: number, _planId?: PlanId): string {
  if (meter === 'midi') {
    return "You've used all your MIDI Generations for this month.\n\nUpgrade your plan to continue.";
  }
  if (meter === 'edit') {
    return "You've used all your AI MIDI Edits for this month.\n\nUpgrade your plan to get more edits.";
  }
  return "You've used all your AI Audio Generations for this month.\n\nUpgrade your plan to get more.";
}

export function allowanceBlock(entitlement: Parameters<typeof usageMeterView>[0], meter: UsageMeter): string | null {
  const view = usageMeterView(entitlement);
  const remaining = meter === 'song'
    ? view.generationsRemaining
    : meter === 'midi'
      ? view.midiGenerationsRemaining
      : view.editsRemaining;
  const limit = meter === 'song'
    ? view.generationLimit
    : meter === 'midi'
      ? view.midiGenerationLimit
      : view.editLimit;
  if (typeof remaining === 'number' && remaining <= 0) {
    return allowanceExhaustedMessage(meter, limit, view.planId);
  }
  return null;
}

export function canCreateAnotherTrack(existingCount: number, maxTracks: number | null): boolean {
  if (typeof maxTracks !== 'number') {
    return true;
  }
  return existingCount < maxTracks;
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
