import { getCookieUser } from "@/lib/auth/request-user";
import { FREE_ENTITLEMENT, type EntitlementSnapshot } from "@/lib/billing/entitlements";
import { getEntitlementForUser } from "@/lib/billing/persist";

export async function loadCurrentEntitlement(): Promise<EntitlementSnapshot> {
  const user = await getCookieUser();
  if (!user) {
    return { ...FREE_ENTITLEMENT };
  }
  return getEntitlementForUser(user.id);
}
