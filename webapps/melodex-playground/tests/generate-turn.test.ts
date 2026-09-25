import { describe, expect, it, vi } from "vitest";

import { runPlaygroundTurn } from "../lib/generate-turn";
import { InvalidMusicProjectError } from "../lib/music-project-schema";
import { PlaygroundError } from "../lib/playground-errors";
import { minimalMusicProject } from "./fixtures";

const quota = {
  generationsRemaining: 9,
  editsRemaining: 30,
  generationLimit: 10,
  editLimit: 30,
};

describe("runPlaygroundTurn metering", () => {
  it("reserves before interpretation and composition", async () => {
    const order: string[] = [];
    const project = minimalMusicProject();
    const result = await runPlaygroundTurn(
      {
        prompt: "Create a chill lo-fi beat at 85 BPM",
        idempotencyKey: "key-1",
        accessToken: "token-1",
        mode: "generate",
      },
      {
        reserve: async () => {
          order.push("reserve");
          return { ok: true, jobId: "job-1" };
        },
        interpret: async () => {
          order.push("interpret");
          return {
            actions: [{ type: "create_song", parameters: { style: "lofi", bpm: 85 } }],
            explanation: "A chill lo-fi beat.",
          };
        },
        compose: () => {
          order.push("compose");
          return project;
        },
        complete: async () => {
          order.push("complete");
        },
        fail: async () => {
          order.push("fail");
        },
        readQuota: async () => quota,
      }
    );

    expect(result.ok).toBe(true);
    expect(order).toEqual(["reserve", "interpret", "compose", "complete"]);
    if (result.ok) {
      expect(result.project).toBe(project);
      expect(result.explanation).toBe("A chill lo-fi beat.");
      expect(result.usage).toEqual(quota);
    }
  });

  it("calls the failure meter when generation fails", async () => {
    const order: string[] = [];
    const result = await runPlaygroundTurn(
      {
        prompt: "Create a chill lo-fi beat at 85 BPM",
        idempotencyKey: "key-2",
        accessToken: "token-2",
        mode: "generate",
      },
      {
        reserve: async () => {
          order.push("reserve");
          return { ok: true, jobId: "job-2" };
        },
        interpret: async () => {
          order.push("interpret");
          throw new PlaygroundError("ai_provider_failed", "The AI planner failed.", 502);
        },
        compose: () => {
          order.push("compose");
          return minimalMusicProject();
        },
        complete: async () => {
          order.push("complete");
        },
        fail: async () => {
          order.push("fail");
        },
        readQuota: async () => quota,
      }
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("ai_provider_failed");
    }
    expect(order).toEqual(["reserve", "interpret", "fail"]);
    expect(order).not.toContain("compose");
    expect(order).not.toContain("complete");
  });

  it("does not call AI when reservation fails", async () => {
    const order: string[] = [];
    const result = await runPlaygroundTurn(
      {
        prompt: "Create a chill lo-fi beat at 85 BPM",
        idempotencyKey: "key-3",
        accessToken: "token-3",
        mode: "generate",
      },
      {
        reserve: async () => {
          order.push("reserve");
          return { ok: false, error: "quota_exceeded", message: "out of gens", meter: "generation" };
        },
        interpret: async () => {
          order.push("interpret");
          return { actions: [], explanation: "nope" };
        },
        compose: () => {
          order.push("compose");
          return minimalMusicProject();
        },
        complete: async () => {
          order.push("complete");
        },
        fail: async () => {
          order.push("fail");
        },
        readQuota: async () => quota,
      }
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("quota_exceeded");
    }
    expect(order).toEqual(["reserve"]);
  });

  it("fails the meter when compose returns an invalid project", async () => {
    const order: string[] = [];
    const result = await runPlaygroundTurn(
      {
        prompt: "Create a chill lo-fi beat at 85 BPM",
        idempotencyKey: "key-4",
        accessToken: "token-4",
        mode: "generate",
      },
      {
        reserve: async () => ({ ok: true, jobId: "job-4" }),
        interpret: async () => ({
          actions: [{ type: "create_song", parameters: { style: "lofi" } }],
          explanation: "ok",
        }),
        compose: () => {
          throw new InvalidMusicProjectError("MusicProject has no playable MIDI notes.");
        },
        complete: async () => {
          order.push("complete");
        },
        fail: async () => {
          order.push("fail");
        },
        readQuota: async () => quota,
      }
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("invalid_project");
    }
    expect(order).toEqual(["fail"]);
  });
});
