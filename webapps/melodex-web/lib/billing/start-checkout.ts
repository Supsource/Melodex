import type { User } from "@supabase/supabase-js";

import { getOrCreateDodoCustomer } from "./customers";
import { dodoCheckoutFailure, getDodoClient } from "./dodo";
import { getDodoProductId, type PaidPlanId } from "./plans";
import { getSiteUrl } from "@/lib/site-url";

export class CheckoutStartError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "CheckoutStartError";
    this.status = status;
  }
}

export function paidPlanCheckoutPath(planId: PaidPlanId): string {
  return `/checkout?plan=${planId}`;
}

export async function createPaidCheckoutUrl(user: User, planId: PaidPlanId): Promise<string> {
  try {
    const productId = getDodoProductId(planId);
    const customerId = await getOrCreateDodoCustomer(user);
    const dodo = getDodoClient();
    const session = await dodo.checkoutSessions.create({
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: { customer_id: customerId },
      return_url: `${getSiteUrl()}/app/pricing?checkout=return`,
      metadata: {
        melodex_user_id: user.id,
        plan_id: planId,
      },
    });

    if (!session.checkout_url) {
      throw new CheckoutStartError("Checkout unavailable", 502);
    }

    return session.checkout_url;
  } catch (error) {
    if (error instanceof CheckoutStartError) {
      throw error;
    }
    if (error instanceof Error && error.message.startsWith("Missing ")) {
      throw new CheckoutStartError(error.message, 500);
    }
    const failure = dodoCheckoutFailure(error);
    throw new CheckoutStartError(failure.error, failure.status);
  }
}
