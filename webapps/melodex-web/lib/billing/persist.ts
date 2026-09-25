import type { Subscription } from "dodopayments/resources/subscriptions";

import { createAdminClient } from "@/lib/supabase/admin";

import {
  deriveEntitlementSnapshot,
  applyCatalogLimits,
  type DodoSubscriptionStatus,
} from "./entitlements";
import { canonicalPlanId, planIdFromDodoProductId, utcMonthBounds, type PlanId } from "./plans";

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
  const planId = planIdFromDodoProductId(params.subscription.product_id);
  if (!planId) {
    throw new Error(`Unmapped Dodo product ${params.subscription.product_id}`);
  }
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
        current_period_start: params.subscription.previous_billing_date,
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
      "id, plan_id, dodo_status, cancel_at_next_billing, current_period_end, current_period_start"
    )
    .eq("user_id", params.userId)
    .eq("is_entitling", true)
    .maybeSingle();

  const latest = entitling
    ? deriveEntitlementSnapshot({
        planId: canonicalPlanId(entitling.plan_id),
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

  await syncAiUsagePeriod({
    userId: params.userId,
    planId: latest.planId,
    entitled: latest.entitled,
    currentPeriodEnd: latest.currentPeriodEnd,
    periodStart:
      typeof entitling?.current_period_start === "string"
        ? entitling.current_period_start
        : typeof params.subscription.previous_billing_date === "string"
          ? params.subscription.previous_billing_date
          : null,
    subscriptionId: entitling?.id ? String(entitling.id) : null,
  });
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
      planId: canonicalPlanId(entitling.plan_id) ?? (console.error("stored plan id is not mapped", entitling.plan_id), null),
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

  return applyCatalogLimits({
    planId: canonicalPlanId(data.plan_id) ?? "free",
    entitled: Boolean(data.entitled),
    status: data.status as import("./entitlements").BillingStatus,
    currentPeriodEnd: (data.current_period_end as string | null) ?? null,
    cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
  });
}

export function fallbackPaidPeriodStart(periodEnd: string): string {
  const end = new Date(periodEnd);
  return new Date(
    Date.UTC(
      end.getUTCFullYear(),
      end.getUTCMonth() - 1,
      end.getUTCDate(),
      end.getUTCHours(),
      end.getUTCMinutes(),
      end.getUTCSeconds()
    )
  ).toISOString();
}

export function buildSyncAiUsagePeriodArgs(params: {
  userId: string;
  planId: PlanId;
  entitled: boolean;
  currentPeriodEnd: string | null;
  periodStart: string | null;
  subscriptionId: string | null;
  now?: Date;
}): {
  p_user_id: string;
  p_plan_id: string;
  p_period_start: string;
  p_period_end: string;
  p_subscription_id: string | null;
  p_now: string;
} {
  const now = params.now ?? new Date();
  const paid =
    params.entitled && params.planId !== "free" && Boolean(params.currentPeriodEnd) && Boolean(params.subscriptionId);
  const bounds = utcMonthBounds(now);
  if (paid) {
    return {
      p_user_id: params.userId,
      p_plan_id: params.planId,
      p_period_start: params.periodStart ?? fallbackPaidPeriodStart(params.currentPeriodEnd as string),
      p_period_end: params.currentPeriodEnd as string,
      p_subscription_id: params.subscriptionId,
      p_now: now.toISOString(),
    };
  }
  return {
    p_user_id: params.userId,
    p_plan_id: "free",
    p_period_start: bounds.start.toISOString(),
    p_period_end: bounds.end.toISOString(),
    p_subscription_id: null,
    p_now: now.toISOString(),
  };
}

async function syncAiUsagePeriod(params: {
  userId: string;
  planId: PlanId;
  entitled: boolean;
  currentPeriodEnd: string | null;
  periodStart: string | null;
  subscriptionId: string | null;
}): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.rpc("sync_ai_usage_period", buildSyncAiUsagePeriodArgs(params));
  if (error) {
    throw new Error("Failed to sync usage period");
  }
}
