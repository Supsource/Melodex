import { PLAN_CATALOG } from '../../common/planCatalog';
import type { EntitlementSnapshot } from '../../common/types';
import { authorizationHeaderRecord } from './authManager';
import { controlGet } from './controlPlaneClient';
import { parseEntitlementSnapshot } from './controlPlaneMessages';

export const FREE_ENTITLEMENT: EntitlementSnapshot = {
  planId: 'free',
  entitled: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  generationLimit: PLAN_CATALOG.free.generationLimit,
  generationsRemaining: PLAN_CATALOG.free.generationLimit,
  generationsUsed: 0,
  midiGenerationLimit: PLAN_CATALOG.free.midiGenerationLimit,
  midiGenerationsRemaining: PLAN_CATALOG.free.midiGenerationLimit,
  midiGenerationsUsed: 0,
  editLimit: PLAN_CATALOG.free.editLimit,
  editsRemaining: PLAN_CATALOG.free.editLimit,
  editsUsed: 0,
  maxTracks: PLAN_CATALOG.free.maxTracks
};

let cache: { snapshot: EntitlementSnapshot; fetchedAt: number } | null = null;
const TTL_MS = 60_000;

export function getCachedEntitlement(): EntitlementSnapshot {
  return cache?.snapshot ?? FREE_ENTITLEMENT;
}

export function clearEntitlementCache(): void {
  cache = null;
}

export async function fetchEntitlements(): Promise<EntitlementSnapshot> {
  if (!authorizationHeaderRecord().Authorization) {
    cache = { snapshot: FREE_ENTITLEMENT, fetchedAt: Date.now() };
    return FREE_ENTITLEMENT;
  }

  const result = await controlGet<unknown>('/v1/me/entitlements');
  if (!result.ok) {
    if (result.status === 401) {
      clearEntitlementCache();
      return FREE_ENTITLEMENT;
    }
    return cache?.snapshot ?? FREE_ENTITLEMENT;
  }

  const snapshot = parseEntitlementSnapshot(result.data);
  if (!snapshot) {
    return cache?.snapshot ?? FREE_ENTITLEMENT;
  }
  cache = { snapshot, fetchedAt: Date.now() };
  return snapshot;
}

export async function getEntitlements(force = false): Promise<EntitlementSnapshot> {
  if (!force && cache && Date.now() - cache.fetchedAt < TTL_MS) {
    return cache.snapshot;
  }
  return fetchEntitlements();
}
