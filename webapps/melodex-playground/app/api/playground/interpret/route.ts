import "server-only";

import { NextResponse } from "next/server";

import { getSessionAccessToken } from "@/lib/control-plane/client";
import { completeGeneration, failGeneration, readQuota, reserveGeneration } from "@/lib/control-plane/meters";
import { interpretPlaygroundPrompt } from "@/lib/interpret";
import { isPlaygroundError } from "@/lib/playground-errors";
import type { MusicProject } from "@/lib/playground-types";
import { emptyPlaygroundProject } from "@/lib/empty-project";

export const maxDuration = 60;

type InterpretBody = {
  prompt?: unknown;
  project?: MusicProject | null;
  idempotencyKey?: unknown;
};

export async function POST(request: Request) {
  const accessToken = await getSessionAccessToken();
  if (!accessToken) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", message: "Sign in to generate music in the playground." },
      { status: 401 }
    );
  }

  let body: InterpretBody;
  try {
    body = (await request.json()) as InterpretBody;
  } catch {
    return NextResponse.json({ ok: false, error: "generation_failed", message: "Invalid JSON." }, { status: 400 });
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return NextResponse.json({ ok: false, error: "generation_failed", message: "Enter a music prompt." }, { status: 400 });
  }

  const project = body.project ?? emptyPlaygroundProject();
  const idempotencyKey =
    typeof body.idempotencyKey === "string" && body.idempotencyKey.trim().length > 0
      ? body.idempotencyKey.trim()
      : crypto.randomUUID();

  const reserved = await reserveGeneration({
    prompt,
    trackTypes: project.tracks.map((track) => track.type),
    idempotencyKey,
    accessToken,
  });
  if (!reserved.ok) {
    const status = reserved.error === "unauthorized" ? 401 : reserved.error === "quota_exceeded" ? 402 : 500;
    return NextResponse.json({ ...reserved }, { status });
  }

  try {
    const interpretation = await interpretPlaygroundPrompt({
      prompt,
      project,
      accessToken,
    });
    await completeGeneration(reserved.jobId, accessToken);
    return NextResponse.json({
      ok: true,
      actions: interpretation.actions,
      explanation: interpretation.explanation,
      usage: await readQuota(accessToken),
    });
  } catch (error) {
    await failGeneration(reserved.jobId, accessToken, isPlaygroundError(error) ? error.code : "ai_provider_failed");
    if (isPlaygroundError(error)) {
      return NextResponse.json({ ok: false, error: error.code, message: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { ok: false, error: "ai_provider_failed", message: "The AI planner failed. Try again." },
      { status: 502 }
    );
  }
}
