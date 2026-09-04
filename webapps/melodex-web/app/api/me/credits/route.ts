import { NextResponse } from "next/server";

import { getUserFromRequest } from "@/lib/auth/request-user";
import { bearerFromRequest, controlFetch } from "@/lib/control-plane/client";

export async function GET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const upstream = await controlFetch("/v1/me/credits", {}, bearerFromRequest(request));
    if (upstream.ok) {
      return NextResponse.json(await upstream.json());
    }
  } catch {
    /* Go unavailable */
  }

  return NextResponse.json({ available: null, reserved: null, unavailable: true });
}
