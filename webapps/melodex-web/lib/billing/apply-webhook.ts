import type { UnwrapWebhookEvent } from "dodopayments/resources/webhooks/webhooks";
import type { Subscription } from "dodopayments/resources/subscriptions";

import { persistSubscriptionForUser, resolveMelodexUserId } from "./persist";

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.active",
  "subscription.renewed",
  "subscription.plan_changed",
  "subscription.on_hold",
  "subscription.paused",
  "subscription.unpaused",
  "subscription.cancelled",
  "subscription.expired",
  "subscription.failed",
  "subscription.updated",
]);

function isSubscriptionEvent(
  event: UnwrapWebhookEvent
): event is Extract<UnwrapWebhookEvent, { data: Subscription; type: string }> {
  return SUBSCRIPTION_EVENTS.has(event.type) && "data" in event && event.data != null;
}

export async function applyVerifiedDodoEvent(event: UnwrapWebhookEvent): Promise<
  | { applied: true; userId: string }
  | { applied: false; reason: "ignored" | "unmapped" }
> {
  if (!isSubscriptionEvent(event)) {
    return { applied: false, reason: "ignored" };
  }

  const subscription = event.data;
  const userId = await resolveMelodexUserId({
    metadata: subscription.metadata,
    dodoCustomerId: subscription.customer.customer_id,
  });

  if (!userId) {
    return { applied: false, reason: "unmapped" };
  }

  await persistSubscriptionForUser({ userId, subscription });
  return { applied: true, userId };
}
