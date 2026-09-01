import type { Subscription } from "dodopayments/resources/subscriptions";

import { createAdminClient } from "@/lib/supabase/admin";

import {
  deriveEntitlementSnapshot,
  type DodoSubscriptionStatus,
} from "./entitlements";
import { planIdFromDodoProductId, type PlanId } from "./plans";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function metadataUserId(
  metadata: Record<string, string | number | boolean> | undefined
): string | null {
  const raw = metadata?.melodex_user_id;
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value || !UUID_RE.test(value)) {
    return null;
  }
  return value;
}

export async function resolveMelodexUserId(params: {
  metadata?: Record<string, string | number | boolean>;
  dodoCustomerId?: string | null;
}): Promise<string | null> {
  const fromMeta = metadataUserId(params.metadata);
  if (fromMeta) {
    return fromMeta;
  }
  const customerId = params.dodoCustomerId?.trim();
  if (!customerId) {
    return null;
  }
  const admin = createAdminClient();
  const { data } = await admin
    .from("billing_customers")
    .select("user_id")
    .eq("dodo_customer_id", customerId)
    .maybeSingle();
  return (data?.user_id as string | undefined) ?? null;
}

function asDodoStatus(status: string): DodoSubscriptionStatus {
  switch (status) {
    case "pending":
    case "active":
    case "on_hold":
    case "paused":
    case "cancelled":
    case "failed":
    case "expired":
      return status;
    default:
      return "expired";
  }
}

export async function persistSubscriptionForUser(params: {
  userId: string;
  subscription: Subscription;
}): Promise<void> {
  const admin = createAdminClient();
  const planId: PlanId = planIdFromDodoProductId(params.subscription.product_id) ?? "free";
  const snapshot = deriveEntitlementSnapshot({
    planId,
    dodoStatus: asDodoStatus(params.subscription.status),
    cancelAtNextBillingDate: params.subscription.cancel_at_next_billing_date,
    currentPeriodEnd: params.subscription.next_billing_date,
  });

  const { data: upserted, error: upsertError } = await admin
    .from("subscriptions")
    .upsert(
      {
        user_id: params.userId,
        dodo_subscription_id: params.subscription.subscription_id,
        dodo_product_id: params.subscription.product_id,
        plan_id: planId,
        dodo_status: params.subscription.status,
        cancel_at_next_billing: params.subscription.cancel_at_next_billing_date,
        current_period_end: params.subscription.next_billing_date,
        is_entitling: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "dodo_subscription_id" }
    )
    .select("id")
    .single();

  if (upsertError || !upserted) {
    throw new Error("Failed to persist subscription");
  }

  const subscriptionRowId = upserted.id as string;

  if (snapshot.entitled) {
    await admin
      .from("subscriptions")
      .update({ is_entitling: false, updated_at: new Date().toISOString() })
      .eq("user_id", params.userId)
      .neq("id", subscriptionRowId);

    const { error: flagError } = await admin
      .from("subscriptions")
      .update({ is_entitling: true, updated_at: new Date().toISOString() })
      .eq("id", subscriptionRowId);

    if (flagError) {
      throw new Error("Failed to set entitling subscription");
    }
  } else {
    await admin
      .from("subscriptions")
      .update({ is_entitling: false, updated_at: new Date().toISOString() })
      .eq("id", subscriptionRowId);
  }

  const { data: entitling } = await admin
    .from("subscriptions")
    .select(
      "id, plan_id, dodo_status, cancel_at_next_billing, current_period_end"
    )
    .eq("user_id", params.userId)
    .eq("is_entitling", true)
    .maybeSingle();

  const latest = entitling
    ? deriveEntitlementSnapshot({
        planId: entitling.plan_id as PlanId,
        dodoStatus: asDodoStatus(entitling.dodo_status as string),
        cancelAtNextBillingDate: Boolean(entitling.cancel_at_next_billing),
        currentPeriodEnd: entitling.current_period_end as string | null,
      })
    : deriveEntitlementSnapshot(null);

  const { error: entitlementError } = await admin.from("user_entitlements").upsert({
    user_id: params.userId,
    subscription_id: entitling?.id ?? null,
    plan_id: latest.planId,
    entitled: latest.entitled,
    status: latest.status,
    current_period_end: latest.currentPeriodEnd,
    cancel_at_period_end: latest.cancelAtPeriodEnd,
    updated_at: new Date().toISOString(),
  });

  if (entitlementError) {
    throw new Error("Failed to persist user entitlement");
  }
}

export async function getEntitlementForUser(userId: string) {
  const admin = createAdminClient();
  const { data: entitling } = await admin
    .from("subscriptions")
    .select("plan_id, dodo_status, cancel_at_next_billing, current_period_end")
    .eq("user_id", userId)
    .eq("is_entitling", true)
    .maybeSingle();

  if (entitling) {
    return deriveEntitlementSnapshot({
      planId: entitling.plan_id as PlanId,
      dodoStatus: asDodoStatus(entitling.dodo_status as string),
      cancelAtNextBillingDate: Boolean(entitling.cancel_at_next_billing),
      currentPeriodEnd: entitling.current_period_end as string | null,
    });
  }

  const { data } = await admin
    .from("user_entitlements")
    .select("plan_id, entitled, status, current_period_end, cancel_at_period_end")
    .eq("user_id", userId)
    .maybeSingle();

  if (!data) {
    return deriveEntitlementSnapshot(null);
  }

  return {
    planId: data.plan_id as PlanId,
    entitled: Boolean(data.entitled),
    status: data.status as import("./entitlements").BillingStatus,
    currentPeriodEnd: (data.current_period_end as string | null) ?? null,
    cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
  };
}
