import type { EntitlementSnapshot, PlanId } from '../../common/types';

const PLAN_IDS: PlanId[] = ['free', 'hobby', 'creator', 'label'];

export function userFacingControlMessage(status: number): string {
  switch (status) {
    case 401:
      return 'Your session expired. Sign in again.';
    case 403:
      return 'This plan does not include billable generation. Upgrade to continue.';
    case 402:
      return 'Not enough credits for this generation.';
    case 409:
      return 'This generation is already being processed.';
    default:
      if (status >= 500) {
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
  const planId = row.planId;
  if (typeof planId !== 'string' || !PLAN_IDS.includes(planId as PlanId)) {
    return null;
  }
  const period = row.currentPeriodEnd;
  const snapshot: EntitlementSnapshot = {
    planId: planId as PlanId,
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
  return snapshot;
}
