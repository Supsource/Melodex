import type { PhraseNote, ContourType } from './motif';

export interface Hook {
  id: string;
  melody: PhraseNote[];
  contour: ContourType;
  rhythm: number[];
  intervalPattern: number[];
}

export interface HookSet {
  mainHook: Hook;
  supportingHook: Hook;
  counterMelody: Hook;
  allHooks: Hook[];
}

export interface HookBrainInput {
  key?: string | undefined;
  genre?: string | undefined;
  tempo?: number | undefined;
  seed?: number | string | undefined;
}
