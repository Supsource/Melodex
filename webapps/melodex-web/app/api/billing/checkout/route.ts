import { NextResponse } from "next/server";

import { getCookieUser } from "@/lib/auth/request-user";
import { isPaidPlanId } from "@/lib/billing/plans";
import { CheckoutStartError, createPaidCheckoutUrl } from "@/lib/billing/start-checkout";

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
    const checkoutUrl = await createPaidCheckoutUrl(user, record.planId);
    return NextResponse.json({ checkoutUrl });
  } catch (error) {
    if (error instanceof CheckoutStartError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }
}
