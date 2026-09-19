import "server-only";

import { interpretPrompt } from "../../../src/services/aiInterpreter";
import type { AIResponse, MusicProject } from "../../../src/common/types";

import { installPlaygroundAirouterTransport } from "./airouter-transport";
import { emptyPlaygroundProject } from "./empty-project";
import { PlaygroundError, isNetworkFailure } from "./playground-errors";

export async function interpretPlaygroundPrompt(input: {
  prompt: string;
  project?: MusicProject | null;
  accessToken: string;
}): Promise<Pick<AIResponse, "actions" | "explanation">> {
  installPlaygroundAirouterTransport(input.accessToken);
  const current = input.project && input.project.tracks.length > 0 ? input.project : emptyPlaygroundProject();
  try {
    const interpretation = await interpretPrompt(input.prompt, current, undefined, "anthropic", undefined, {
      requireCloud: true,
    });
    return {
      actions: interpretation.actions.filter((action) => action.type !== "generate_instrument"),
      explanation: interpretation.explanation,
    };
  } catch (error) {
    if (isNetworkFailure(error)) {
      throw new PlaygroundError(
        "ai_provider_failed",
        "The AI planner is unavailable. Try again in a moment.",
        502
      );
    }
    throw new PlaygroundError(
      "ai_provider_failed",
      "The AI planner could not understand that request. Try a shorter prompt.",
      502
    );
  }
}
