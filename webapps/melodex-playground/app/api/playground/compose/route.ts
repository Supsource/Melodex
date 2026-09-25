import "server-only";

import { NextResponse } from "next/server";

import { composePlaygroundProject } from "@/lib/compose";
import { getSessionAccessToken } from "@/lib/control-plane/client";
import { InvalidMusicProjectError, parseMusicProject } from "@/lib/music-project-schema";
import type { MusicAction, MusicProject } from "@/lib/playground-types";

export const maxDuration = 60;

type ComposeBody = {
  prompt?: unknown;
  actions?: unknown;
  project?: MusicProject | null;
  explanation?: unknown;
  mode?: unknown;
};

export async function POST(request: Request) {
  const accessToken = await getSessionAccessToken();
  if (!accessToken) {
    return NextResponse.json(
      { ok: false, error: "unauthorized", message: "Sign in to compose music in the playground." },
      { status: 401 }
    );
  }

  let body: ComposeBody;
  try {
    body = (await request.json()) as ComposeBody;
  } catch {
    return NextResponse.json({ ok: false, error: "generation_failed", message: "Invalid JSON." }, { status: 400 });
  }

  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  const actions = Array.isArray(body.actions) ? (body.actions as MusicAction[]) : [];
  const mode = body.mode === "edit" || body.mode === "generate" ? body.mode : undefined;
  const explanation = typeof body.explanation === "string" ? body.explanation : "Composed a short Melodex project.";

  try {
    if (body.project && body.project.tracks.length > 0) {
      parseMusicProject(body.project);
    }
    const project = composePlaygroundProject({
      prompt,
      actions,
      currentProject: body.project ?? null,
      mode,
    });
    return NextResponse.json({
      ok: true,
      project,
      explanation,
    });
  } catch (error) {
    if (error instanceof InvalidMusicProjectError) {
      return NextResponse.json({ ok: false, error: "invalid_project", message: error.message }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, error: "generation_failed", message: "Could not compose that project. Try again." },
      { status: 500 }
    );
  }
}
