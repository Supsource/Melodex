import { NextResponse } from "next/server";

import { getUserFromRequest } from "@/lib/auth/request-user";
import { getEntitlementForUser } from "@/lib/billing/persist";
import { bearerFromRequest, controlFetch } from "@/lib/control-plane/client";

export async function GET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const upstream = await controlFetch("/v1/me/entitlements", {}, bearerFromRequest(request));
    if (upstream.ok) {
      return NextResponse.json(await upstream.json());
    }
  } catch {
    /* Go unavailable */
  }

  const entitlement = await getEntitlementForUser(user.id);
  return NextResponse.json(entitlement);
}
