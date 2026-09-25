import "server-only";

import { controlFetch } from "./client";
import { PlaygroundError, isNetworkFailure } from "../playground-errors";
import type { PlaygroundQuota } from "../playground-types";
import { studioDownloadUrl } from "../site-url";

export function asQuota(value: unknown): PlaygroundQuota {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    generationsRemaining: Number(record.generationsRemaining ?? 0),
    editsRemaining: Number(record.editsRemaining ?? 0),
    generationLimit: Number(record.generationLimit ?? 0),
    editLimit: Number(record.editLimit ?? 0),
  };
}

export function playgroundQuotaMessage(meter: string): string {
  if (meter === "edit") {
    return "You've used this month's free playground edits. Download Melodex Studio for the full production experience.";
  }
  return "You've used this month's free playground generations. Download Melodex Studio for the full production experience.";
}

async function safeControlFetch(
  path: string,
  init: RequestInit,
  accessToken: string
): Promise<Response> {
  try {
    return await controlFetch(path, init, accessToken);
  } catch (error) {
    if (isNetworkFailure(error) || error instanceof TypeError) {
      throw new PlaygroundError(
        "control_plane_unavailable",
        "Could not reach the Melodex API. Start the local API on port 18080 or check MELODEX_API_URL.",
        503
      );
    }
    throw error;
  }
}

export async function readQuota(accessToken: string): Promise<PlaygroundQuota> {
  try {
    const response = await safeControlFetch("/v1/me/entitlements", {}, accessToken);
    if (!response.ok) {
      return {
        generationsRemaining: 0,
        editsRemaining: 0,
        generationLimit: 0,
        editLimit: 0,
      };
    }
    return asQuota(await response.json());
  } catch {
    return {
      generationsRemaining: 0,
      editsRemaining: 0,
      generationLimit: 0,
      editLimit: 0,
    };
  }
}

export type ReserveResult =
  | { ok: true; jobId: string }
  | {
      ok: false;
      error: "unauthorized" | "quota_exceeded" | "generation_failed" | "control_plane_unavailable";
      message: string;
      meter?: string;
      downloadUrl?: string;
    };

export async function reserveGeneration(input: {
  prompt: string;
  trackTypes: string[];
  idempotencyKey: string;
  accessToken: string;
}): Promise<ReserveResult> {
  const started = await safeControlFetch(
    "/v1/generations",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify({
        prompt: input.prompt,
        trackTypes: input.trackTypes,
        provider: "local",
      }),
    },
    input.accessToken
  );

  if (started.status === 401) {
    return {
      ok: false,
      error: "unauthorized",
      message: "Sign in to generate music in the playground.",
    };
  }

  if (started.status === 402) {
    const body = (await started.json().catch(() => ({}))) as { meter?: string; error?: string };
    const meter = body.meter ?? "generation";
    return {
      ok: false,
      error: "quota_exceeded",
      meter,
      message: playgroundQuotaMessage(meter),
      downloadUrl: studioDownloadUrl(),
    };
  }

  if (!started.ok) {
    const body = (await started.json().catch(() => ({}))) as { error?: string };
    return {
      ok: false,
      error: "generation_failed",
      message: body.error ?? "Could not start generation.",
    };
  }

  const job = (await started.json()) as { id?: string };
  if (!job.id) {
    return { ok: false, error: "generation_failed", message: "Generation job was missing an id." };
  }
  return { ok: true, jobId: job.id };
}

export async function completeGeneration(jobId: string, accessToken: string): Promise<void> {
  await safeControlFetch(`/v1/generations/${jobId}/complete`, { method: "POST" }, accessToken);
}

export async function failGeneration(jobId: string, accessToken: string, errorCode: string): Promise<void> {
  await safeControlFetch(
    `/v1/generations/${jobId}/fail`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ errorCode }),
    },
    accessToken
  );
}
