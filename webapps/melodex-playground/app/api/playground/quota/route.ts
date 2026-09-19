import "server-only";

import { NextResponse } from "next/server";

import { controlFetch, getSessionAccessToken } from "@/lib/control-plane/client";
import { asQuota } from "@/lib/control-plane/meters";
import { isNetworkFailure, isPlaygroundError } from "@/lib/playground-errors";
import { studioDownloadUrl } from "@/lib/site-url";

export async function GET() {
  const accessToken = await getSessionAccessToken();
  if (!accessToken) {
    return NextResponse.json(
      { error: "unauthorized", downloadUrl: studioDownloadUrl() },
      { status: 401 }
    );
  }

  try {
    const upstream = await controlFetch("/v1/me/entitlements", {}, accessToken);
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "quota_unavailable", downloadUrl: studioDownloadUrl() },
        { status: upstream.status === 401 ? 401 : 503 }
      );
    }
    const entitlement = await upstream.json();
    return NextResponse.json({
      ...asQuota(entitlement),
      downloadUrl: studioDownloadUrl(),
    });
  } catch (error) {
    if (isPlaygroundError(error) || isNetworkFailure(error)) {
      return NextResponse.json(
        {
          error: "control_plane_unavailable",
          message: "Could not load usage. The Melodex API is unreachable.",
          downloadUrl: studioDownloadUrl(),
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "control_plane_unavailable", downloadUrl: studioDownloadUrl() },
      { status: 503 }
    );
  }
}
