import { NextResponse } from "next/server";

import { getCookieUser } from "@/lib/auth/request-user";
import { getOrCreateDodoCustomer } from "@/lib/billing/customers";
import { getDodoClient } from "@/lib/billing/dodo";
import { getDodoProductId, isPaidPlanId } from "@/lib/billing/plans";
import { getSiteUrl } from "@/lib/site-url";

export async function POST(request: Request) {
  const user = await getCookieUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const record = body as Record<string, unknown>;
  if ("productId" in record || "product_id" in record || "dodoProductId" in record) {
    return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  }

  if (!isPaidPlanId(record.planId)) {
    return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  }

  try {
    const productId = getDodoProductId(record.planId);
    const customerId = await getOrCreateDodoCustomer(user);
    const dodo = getDodoClient();
    const session = await dodo.checkoutSessions.create({
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: { customer_id: customerId },
      return_url: `${getSiteUrl()}/app/pricing?checkout=return`,
      metadata: {
        melodex_user_id: user.id,
        plan_id: record.planId,
      },
    });

    if (!session.checkout_url) {
      return NextResponse.json({ error: "Checkout unavailable" }, { status: 502 });
    }

    return NextResponse.json({ checkoutUrl: session.checkout_url });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Checkout failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
