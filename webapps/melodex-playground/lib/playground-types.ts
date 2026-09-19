import type { MusicAction, MusicProject } from "../../../src/common/types";

export type { MusicAction, MusicProject };

export type PlaygroundQuota = {
  generationsRemaining: number;
  editsRemaining: number;
  generationLimit: number;
  editLimit: number;
};

export type PlaygroundUsage = PlaygroundQuota;

export type PlaygroundErrorName =
  | "generation_failed"
  | "ai_provider_failed"
  | "invalid_project"
  | "quota_exceeded"
  | "unauthorized"
  | "network_failure"
  | "duplicate_request"
  | "edit_failed"
  | "control_plane_unavailable";

export type PlaygroundGenerateOk = {
  ok: true;
  project: MusicProject;
  explanation: string;
  usage: PlaygroundUsage;
  remaining: PlaygroundQuota;
};

export type PlaygroundGenerateQuota = {
  ok: false;
  error: "quota_exceeded";
  meter: string;
  message: string;
  downloadUrl: string;
};

export type PlaygroundGenerateAuth = {
  ok: false;
  error: "unauthorized";
  message: string;
};

export type PlaygroundGenerateFail = {
  ok: false;
  error: Exclude<PlaygroundErrorName, "quota_exceeded" | "unauthorized">;
  message: string;
};

export type PlaygroundGenerateResult =
  | PlaygroundGenerateOk
  | PlaygroundGenerateQuota
  | PlaygroundGenerateAuth
  | PlaygroundGenerateFail;

export type PlaygroundInterpretOk = {
  ok: true;
  actions: import("../../../src/common/types").MusicAction[];
  explanation: string;
  usage?: PlaygroundUsage;
};

export type PlaygroundComposeOk = {
  ok: true;
  project: MusicProject;
  explanation: string;
};
