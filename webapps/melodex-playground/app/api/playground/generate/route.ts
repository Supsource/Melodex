import "server-only";

import { NextResponse } from "next/server";

import { runPlaygroundTurn } from "@/lib/generate-turn";
import { getSessionAccessToken } from "@/lib/control-plane/client";
import type { MusicProject } from "@/lib/playground-types";
import { isPlaygroundError } from "@/lib/playground-errors";

export const maxDuration = 60;

type GenerateBody = {
  prompt?: unknown;
  project?: MusicProject | null;
  idempotencyKey?: unknown;
  mode?: unknown;
};

function statusFor(result: { ok: boolean; error?: string }): number {
  if (result.ok) return 200;
  switch (result.error) {
    case "unauthorized":
      return 401;
    case "quota_exceeded":
      return 402;
    case "duplicate_request":
      return 409;
    case "control_plane_unavailable":
    case "ai_provider_failed":
      return 502;
    case "invalid_project":
    case "generation_failed":
    case "edit_failed":
    case "network_failure":
    default:
      return 500;
  }
}

export async function POST(request: Request) {
  const accessToken = await getSessionAccessToken();
  if (!accessToken) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", message: "Sign in to generate music in the playground." },
      { status: 401 }
    );
  }

  let body: GenerateBody;
  try {
    body = (await request.json()) as GenerateBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "generation_failed", message: "Invalid JSON." },
      { status: 400 }
    );
  }

  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  const idempotencyKey =
    typeof body.idempotencyKey === "string" && body.idempotencyKey.trim().length > 0
      ? body.idempotencyKey.trim()
      : crypto.randomUUID();
  const mode = body.mode === "edit" || body.mode === "generate" ? body.mode : undefined;

  try {
    const result = await runPlaygroundTurn({
      prompt,
      project: body.project ?? null,
      idempotencyKey,
      accessToken,
      mode,
    });
    return NextResponse.json(result, { status: statusFor(result) });
  } catch (error) {
    if (isPlaygroundError(error)) {
      return NextResponse.json(
        { ok: false, error: error.code, message: error.message },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { ok: false, error: "generation_failed", message: "Generation failed. Try again." },
      { status: 500 }
    );
  }
}
