import type { EntitlementSnapshot } from '../../common/types';
import {
  authorizationHeaderRecord,
  clearToken,
  melodexApiBaseUrl,
  refreshDesktopSession
} from './authManager';

const FREE_ENTITLEMENT: EntitlementSnapshot = {
  planId: 'free',
  entitled: false,
  status: 'none',
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false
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
  const headers = authorizationHeaderRecord();
  if (!headers.Authorization) {
    cache = { snapshot: FREE_ENTITLEMENT, fetchedAt: Date.now() };
    return FREE_ENTITLEMENT;
  }

  const request = async (): Promise<Response> =>
    fetch(`${melodexApiBaseUrl()}/api/me/entitlements`, { headers });

  let response = await request();
  if (response.status === 401) {
    const refreshed = await refreshDesktopSession();
    if (refreshed) {
      response = await fetch(`${melodexApiBaseUrl()}/api/me/entitlements`, {
        headers: authorizationHeaderRecord()
      });
    } else {
      await clearToken();
      clearEntitlementCache();
      return FREE_ENTITLEMENT;
    }
  }

  if (!response.ok) {
    return cache?.snapshot ?? FREE_ENTITLEMENT;
  }

  const snapshot = (await response.json()) as EntitlementSnapshot;
  cache = { snapshot, fetchedAt: Date.now() };
  return snapshot;
}

export async function getEntitlements(force = false): Promise<EntitlementSnapshot> {
  if (!force && cache && Date.now() - cache.fetchedAt < TTL_MS) {
    return cache.snapshot;
  }
  return fetchEntitlements();
}
