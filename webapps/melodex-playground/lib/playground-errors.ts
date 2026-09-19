export type PlaygroundErrorCode =
  | "generation_failed"
  | "ai_provider_failed"
  | "invalid_project"
  | "quota_exceeded"
  | "unauthorized"
  | "network_failure"
  | "duplicate_request"
  | "edit_failed"
  | "control_plane_unavailable";

export class PlaygroundError extends Error {
  readonly code: PlaygroundErrorCode;
  readonly status: number;
  readonly extra: Record<string, unknown>;

  constructor(
    code: PlaygroundErrorCode,
    message: string,
    status = 500,
    extra: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = "PlaygroundError";
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export function isPlaygroundError(value: unknown): value is PlaygroundError {
  return value instanceof PlaygroundError;
}

export function userSafeErrorMessage(error: unknown, fallback: string): string {
  if (isPlaygroundError(error)) {
    return error.message;
  }
  if (error instanceof Error && error.name === "InvalidMusicProjectError") {
    return error.message;
  }
  return fallback;
}

export function isNetworkFailure(error: unknown): boolean {
  if (isPlaygroundError(error) && error.code === "network_failure") {
    return true;
  }
  if (!(error instanceof Error)) {
    return false;
  }
  const message = error.message.toLowerCase();
  return (
    error.name === "TypeError" &&
    (message.includes("fetch failed") || message.includes("failed to fetch") || message.includes("econnrefused"))
  );
}
