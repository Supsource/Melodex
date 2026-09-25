import { getDesktopApi, hasElectronBridge } from './ipc';
import { projectTrackTypes } from '../../common/aiUsageClassify';
import { isBillableAiRoute } from '../../common/billableRoutes';
import type { MusicProject } from '../../common/types';
import { isGenerateInstrumentPrompt } from '../../common/generateInstrument';
import { isGenerateInstrumentGroupPrompt } from '../../common/generateInstrumentGroup';
import { isFullArrangementPrompt } from '../../common/fullArrangement';
import { isClearProjectEdit, isNewLyriaGeneration, type GenerationMode } from '../../common/generationMode';
import { isExplicitNewSongGenerationPrompt } from '../../services/aiCommandRouter';

export { isBillableAiRoute };

/** Lyria/OpenRouter billing is only for the audio modes. MIDI stays on the machine. */
export function generationJobProvider(prompt: string, generationMode?: GenerationMode): 'lyria' | 'local' {
  if (generationMode === 'midi') {
    return 'local';
  }
  if (!isClearProjectEdit(prompt) && (isNewLyriaGeneration(prompt) || isGenerateInstrumentPrompt(prompt) || isGenerateInstrumentGroupPrompt(prompt) || isFullArrangementPrompt(prompt))) {
    return 'lyria';
  }
  return 'local';
}

/** MIDI generation does not contact the control API. Audio modes still reserve a server job. */
export function shouldReserveServerGeneration(
  routeKind: string,
  trackCount: number,
  prompt: string,
  generationMode?: GenerationMode
): boolean {
  if (generationMode === 'midi') {
    return false;
  }
  return shouldBillAiTurn(routeKind, trackCount, prompt);
}

/** Empty-project Copilot/metadata turns must not begin a generation job. */
export function shouldBillAiTurn(routeKind: string, trackCount: number, prompt: string): boolean {
  if (!isClearProjectEdit(prompt) && (isNewLyriaGeneration(prompt) || isGenerateInstrumentPrompt(prompt) || isGenerateInstrumentGroupPrompt(prompt) || isFullArrangementPrompt(prompt))) {
    return true;
  }
  if (!isBillableAiRoute(routeKind)) {
    return false;
  }
  if (trackCount > 0) {
    return true;
  }
  return isExplicitNewSongGenerationPrompt(prompt);
}

export class ReportedGenerationError extends Error {
  override name = 'ReportedGenerationError';
}

/**
 * Reserve a server usage unit for one user AI turn, run local work, then complete or fail.
 * No-ops outside Electron so local-first tests and browser fallback still run.
 */
export async function withServerGenerationJob(
  input: {
    prompt: string;
    project: MusicProject | null;
    idempotencyKey: string;
    generationMode?: GenerationMode;
  },
  run: () => Promise<void>
): Promise<void> {
  if (!hasElectronBridge()) {
    await run();
    return;
  }

  const api = getDesktopApi();
  const started = await api.controlPlane.beginGeneration({
    prompt: input.prompt,
    trackTypes: projectTrackTypes(input.project),
    provider: generationJobProvider(input.prompt, input.generationMode),
    idempotencyKey: input.idempotencyKey
  });
  if (!started.ok) {
    throw new Error(started.message);
  }

  try {
    await run();
  } catch (error) {
    try {
      const failed = await api.controlPlane.failGeneration(started.data.id, 'generation_failed');
      if (!failed.ok) {
        void api.controlPlane.failGeneration(started.data.id, 'generation_failed');
      }
    } catch {
      void api.controlPlane.failGeneration(started.data.id, 'generation_failed');
    }
    throw error;
  }

  const completed = await api.controlPlane.completeGeneration(started.data.id);
  if (!completed.ok) {
    console.warn('[control-plane] generation complete deferred');
    void api.controlPlane.completeGeneration(started.data.id);
  }
}
