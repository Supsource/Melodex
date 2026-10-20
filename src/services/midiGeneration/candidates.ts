import type { MidiGenerationMode, MidiGenerationResult } from './types';

/** A generated-but-not-yet-placed result. Held in memory only; placing it is what mutates the project. */
export interface MidiCandidate {
  id: string;
  prompt: string;
  mode: MidiGenerationMode;
  bars: number;
  targetTrackId?: string | undefined;
  startBar?: number | undefined;
  result: MidiGenerationResult;
}

const MAX = 8;
const store = new Map<string, MidiCandidate>();

export function storeCandidate(c: Omit<MidiCandidate, 'id'>): MidiCandidate {
  const id = `gen-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const full = { ...c, id };
  store.set(id, full);
  while (store.size > MAX) store.delete(store.keys().next().value as string);
  return full;
}

export function getCandidate(id: string): MidiCandidate | undefined {
  return store.get(id);
}

export function clearCandidates(): void {
  store.clear();
}
