import { canonicalPlanId } from '../../common/planCatalog';
import type { EntitlementSnapshot, PlanId } from '../../common/types';

const PLAN_IDS: PlanId[] = ['free', 'hobby', 'creator', 'producer'];

function isGenericUpstreamMessage(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return normalized === 'upstream unavailable'
    || normalized === 'internal server error'
    || normalized === 'ai unavailable';
}

export function userFacingControlMessage(status: number, serverMessage?: string): string {
  if ((status === 402 || status === 403) && serverMessage && serverMessage.trim().length > 0) {
    return serverMessage.trim();
  }
  switch (status) {
    case 401:
      return 'Your session expired. Sign in again.';
    case 403:
      return 'Upgrade to continue using AI. The studio stays fully usable.';
    case 402:
      return 'You’ve used this month’s AI allowance. The studio stays fully usable — upgrade for more AI.';
    case 409:
      return 'This generation is already being processed.';
    default:
      if (status >= 500) {
        const detail = serverMessage?.trim() ?? '';
        if (detail.length > 0 && detail.length <= 180 && !isGenericUpstreamMessage(detail)) {
          return detail;
        }
        return 'Melodex is temporarily unavailable. Try again in a moment.';
      }
      return 'Unable to complete that request.';
  }
}

export function parseEntitlementSnapshot(raw: unknown): EntitlementSnapshot | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const row = raw as Record<string, unknown>;
  const rawPlan = row.planId;
  const planId = typeof rawPlan === 'string' ? canonicalPlanId(rawPlan) : null;
  if (!planId || !PLAN_IDS.includes(planId)) {
    return null;
  }
  const period = row.currentPeriodEnd;
  const snapshot: EntitlementSnapshot = {
    planId,
    entitled: Boolean(row.entitled),
    status:
      typeof row.status === 'string'
        ? (row.status as EntitlementSnapshot['status'])
        : 'none',
    currentPeriodEnd: typeof period === 'string' ? period : null,
    cancelAtPeriodEnd: Boolean(row.cancelAtPeriodEnd)
  };
  if (typeof row.monthlyCredits === 'number') {
    snapshot.monthlyCredits = row.monthlyCredits;
  }
  if (typeof row.creditsAvailable === 'number') {
    snapshot.creditsAvailable = row.creditsAvailable;
  }
  if (typeof row.creditsReserved === 'number') {
    snapshot.creditsReserved = row.creditsReserved;
  }
  if (typeof row.generationLimit === 'number') {
    snapshot.generationLimit = row.generationLimit;
  }
  if (typeof row.midiGenerationLimit === 'number') {
    snapshot.midiGenerationLimit = row.midiGenerationLimit;
  }
  if (typeof row.editLimit === 'number') {
    snapshot.editLimit = row.editLimit;
  }
  if (typeof row.maxTracks === 'number' || row.maxTracks === null) {
    snapshot.maxTracks = row.maxTracks as number | null;
  }
  if (typeof row.generationsUsed === 'number') {
    snapshot.generationsUsed = row.generationsUsed;
  }
  if (typeof row.generationsRemaining === 'number') {
    snapshot.generationsRemaining = row.generationsRemaining;
  }
  if (typeof row.generationsReserved === 'number') {
    snapshot.generationsReserved = row.generationsReserved;
  }
  if (typeof row.midiGenerationsUsed === 'number') {
    snapshot.midiGenerationsUsed = row.midiGenerationsUsed;
  }
  if (typeof row.midiGenerationsRemaining === 'number') {
    snapshot.midiGenerationsRemaining = row.midiGenerationsRemaining;
  }
  if (typeof row.midiGenerationsReserved === 'number') {
    snapshot.midiGenerationsReserved = row.midiGenerationsReserved;
  }
  if (typeof row.editsUsed === 'number') {
    snapshot.editsUsed = row.editsUsed;
  }
  if (typeof row.editsRemaining === 'number') {
    snapshot.editsRemaining = row.editsRemaining;
  }
  if (typeof row.editsReserved === 'number') {
    snapshot.editsReserved = row.editsReserved;
  }
  return snapshot;
}
