import { NextResponse } from "next/server";

import { getCookieUser } from "@/lib/auth/request-user";
import { getMappedDodoCustomerId } from "@/lib/billing/customers";
import { getDodoClient } from "@/lib/billing/dodo";
import { getSiteUrl } from "@/lib/site-url";

export async function POST() {
  const user = await getCookieUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const customerId = await getMappedDodoCustomerId(user.id);
  if (!customerId) {
    return NextResponse.json({ error: "No billing customer" }, { status: 404 });
  }

  try {
    const dodo = getDodoClient();
    const portal = await dodo.customers.customerPortal.create(customerId, {
      return_url: `${getSiteUrl()}/app/account`,
    });
    return NextResponse.json({ portalUrl: portal.link });
  } catch {
    return NextResponse.json({ error: "Portal unavailable" }, { status: 502 });
  }
}
