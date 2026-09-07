export type ComposerGenerationEngine = 'melodex' | 'lyria';

export const COMPOSER_ENGINE_STORAGE_KEY = 'melodex-studio.copilot.generation-engine.v1';

const ALLOWED: readonly ComposerGenerationEngine[] = ['melodex', 'lyria'];

export function readComposerGenerationEngine(): ComposerGenerationEngine {
  if (typeof window === 'undefined') {
    return 'melodex';
  }
  try {
    const raw = window.localStorage.getItem(COMPOSER_ENGINE_STORAGE_KEY);
    if (raw && (ALLOWED as readonly string[]).includes(raw)) {
      return raw as ComposerGenerationEngine;
    }
  } catch {
    /* ignore */
  }
  return 'melodex';
}

export function persistComposerGenerationEngine(value: ComposerGenerationEngine): void {
  try {
    window.localStorage.setItem(COMPOSER_ENGINE_STORAGE_KEY, value);
  } catch {
    /* ignore */
  }
}
