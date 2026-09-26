import { NextResponse } from "next/server";

import { getCookieUser } from "@/lib/auth/request-user";
import {
  CheckoutStartError,
  createPaidCheckoutUrl,
  paidPlanCheckoutPath,
} from "@/lib/billing/start-checkout";
import { isPaidPlanId } from "@/lib/billing/plans";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const planId = url.searchParams.get("plan");

  if (!isPaidPlanId(planId)) {
    return NextResponse.redirect(new URL("/pricing", url.origin));
  }

  const user = await getCookieUser();
  if (!user) {
    const next = paidPlanCheckoutPath(planId);
    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent(next)}`, url.origin)
    );
  }

  try {
    const checkoutUrl = await createPaidCheckoutUrl(user, planId);
    return NextResponse.redirect(checkoutUrl);
  } catch (error) {
    const dest = new URL("/pricing", url.origin);
    dest.searchParams.set("checkout", "failed");
    if (error instanceof CheckoutStartError && error.status === 422) {
      dest.searchParams.set("reason", "unavailable");
    }
    return NextResponse.redirect(dest);
  }
}
