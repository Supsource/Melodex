import { NextResponse } from "next/server";

import { claimDesktopAuthByVerifier } from "@/lib/auth/desktop-codes";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const record = body as Record<string, unknown>;
  const codeVerifier = typeof record.code_verifier === "string" ? record.code_verifier : "";

  const result = await claimDesktopAuthByVerifier(codeVerifier);
  if (!result.ok) {
    if (result.reason === "pending") {
      return new NextResponse(null, { status: 204 });
    }
    const status = result.reason === "expired" ? 410 : 400;
    return NextResponse.json({ error: "Invalid authorization" }, { status });
  }

  return NextResponse.json({
    access_token: result.tokens.access_token,
    refresh_token: result.tokens.refresh_token,
    expires_at: result.tokens.expires_at ?? null,
  });
}
