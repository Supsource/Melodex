import { NextResponse } from "next/server";

import { getUserFromRequest } from "@/lib/auth/request-user";
import { getEntitlementForUser } from "@/lib/billing/persist";

export async function GET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const entitlement = await getEntitlementForUser(user.id);
  return NextResponse.json(entitlement);
}
