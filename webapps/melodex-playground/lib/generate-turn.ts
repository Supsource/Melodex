import "server-only";

import type { MusicAction, MusicProject } from "../../../src/common/types";

import { composePlaygroundProject, type PlaygroundComposeMode } from "./compose";
import {
  completeGeneration,
  failGeneration,
  readQuota,
  reserveGeneration,
  type ReserveResult,
} from "./control-plane/meters";
import { interpretPlaygroundPrompt } from "./interpret";
import { InvalidMusicProjectError } from "./music-project-schema";
import { emptyPlaygroundProject } from "./empty-project";
import { PlaygroundError, isPlaygroundError, userSafeErrorMessage } from "./playground-errors";
import type { PlaygroundGenerateResult, PlaygroundQuota } from "./playground-types";

export type { PlaygroundGenerateResult, PlaygroundQuota } from "./playground-types";

const inFlightTokens = new Set<string>();

export type PlaygroundTurnDeps = {
  interpret: typeof interpretPlaygroundPrompt;
  compose: typeof composePlaygroundProject;
  reserve: typeof reserveGeneration;
  complete: typeof completeGeneration;
  fail: typeof failGeneration;
  readQuota: typeof readQuota;
};

const defaultDeps: PlaygroundTurnDeps = {
  interpret: interpretPlaygroundPrompt,
  compose: composePlaygroundProject,
  reserve: reserveGeneration,
  complete: completeGeneration,
  fail: failGeneration,
  readQuota: readQuota,
};

function fromReserveFailure(reserved: Exclude<ReserveResult, { ok: true }>): PlaygroundGenerateResult {
  if (reserved.error === "quota_exceeded") {
    return {
      ok: false,
      error: "quota_exceeded",
      meter: reserved.meter ?? "generation",
      message: reserved.message,
      downloadUrl: reserved.downloadUrl ?? "",
    };
  }
  if (reserved.error === "unauthorized") {
    return { ok: false, error: "unauthorized", message: reserved.message };
  }
  if (reserved.error === "control_plane_unavailable") {
    return { ok: false, error: "control_plane_unavailable", message: reserved.message };
  }
  return { ok: false, error: "generation_failed", message: reserved.message };
}

export async function runPlaygroundTurn(
  input: {
    prompt: string;
    project?: MusicProject | null;
    idempotencyKey: string;
    accessToken: string;
    mode?: PlaygroundComposeMode;
  },
  deps: Partial<PlaygroundTurnDeps> = {}
): Promise<PlaygroundGenerateResult> {
  const resolved: PlaygroundTurnDeps = { ...defaultDeps, ...deps };
  const prompt = input.prompt.trim();
  if (!prompt) {
    return { ok: false, error: "generation_failed", message: "Enter a music prompt." };
  }

  const mode: PlaygroundComposeMode =
    input.mode ?? (input.project && input.project.tracks.length > 0 ? "edit" : "generate");

  if (mode === "edit" && (!input.project || input.project.tracks.length === 0)) {
    return { ok: false, error: "edit_failed", message: "Generate a project before making an edit." };
  }

  const lockKey = `${input.accessToken}:${mode}`;
  if (inFlightTokens.has(lockKey)) {
    return {
      ok: false,
      error: "duplicate_request",
      message: "Generation is already running. Wait for it to finish.",
    };
  }
  inFlightTokens.add(lockKey);

  let jobId: string | null = null;
  try {
    const current = input.project ?? emptyPlaygroundProject();
    const reserved = await resolved.reserve({
      prompt,
      trackTypes: current.tracks.map((track) => track.type),
      idempotencyKey: input.idempotencyKey,
      accessToken: input.accessToken,
    });

    if (!reserved.ok) {
      return fromReserveFailure(reserved);
    }

    jobId = reserved.jobId;

    const interpretation = await resolved.interpret({
      prompt,
      project: current.tracks.length > 0 ? current : null,
      accessToken: input.accessToken,
    });

    let project: MusicProject;
    try {
      project = resolved.compose({
        prompt,
        actions: interpretation.actions as MusicAction[],
        currentProject: mode === "edit" ? current : null,
        mode,
      });
    } catch (error) {
      if (error instanceof InvalidMusicProjectError) {
        throw new PlaygroundError("invalid_project", "The generator returned an invalid project. Try again.", 500);
      }
      if (mode === "edit") {
        throw new PlaygroundError("edit_failed", "That edit could not be applied. Try a simpler change.", 500);
      }
      throw new PlaygroundError("generation_failed", "Could not compose that project. Try again.", 500);
    }

    await resolved.complete(jobId, input.accessToken);
    const usage = await resolved.readQuota(input.accessToken);
    return {
      ok: true,
      project,
      explanation: interpretation.explanation,
      usage,
      remaining: usage,
    };
  } catch (error) {
    if (jobId) {
      try {
        await resolved.fail(
          jobId,
          input.accessToken,
          isPlaygroundError(error) ? error.code : "generation_failed"
        );
      } catch {
        // Meter failure must not replace the original error.
      }
    }
    if (isPlaygroundError(error)) {
      if (error.code === "unauthorized") {
        return { ok: false, error: "unauthorized", message: error.message };
      }
      if (error.code === "quota_exceeded") {
        return {
          ok: false,
          error: "quota_exceeded",
          meter: typeof error.extra.meter === "string" ? error.extra.meter : "generation",
          message: error.message,
          downloadUrl: typeof error.extra.downloadUrl === "string" ? error.extra.downloadUrl : "",
        };
      }
      return { ok: false, error: error.code, message: error.message };
    }
    return {
      ok: false,
      error: "generation_failed",
      message: userSafeErrorMessage(error, "Generation failed. Try again."),
    };
  } finally {
    inFlightTokens.delete(lockKey);
  }
}
