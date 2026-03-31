/**
 * generationVariation.ts
 *
 * Supplies per-call entropy so every generateSongStructure() invocation
 * produces a noticeably different arrangement even when project parameters
 * are identical.
 *
 * Usage:
 *   1. Call createGenerationToken() once per user action.
 *   2. Pass the token to generateSongStructure() via GenerateMidiOptions.
 *   3. All internal seed strings are prefixed with the token.
 */

import type { ArrangementSection } from '../common/types';

export type GenerationStyle = 'lofi' | 'hiphop' | 'cinematic';

// ---------------------------------------------------------------------------
// Token
// ---------------------------------------------------------------------------

/**
 * Creates a unique generation token combining timestamp + random fraction.
 * Sub-millisecond safety: two rapid calls still return distinct tokens.
 */
export function createGenerationToken(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// Deterministic pick using token
// ---------------------------------------------------------------------------

function hashStr(s: string): number {
  let hash = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministically pick one item from a pool using a per-generation token
 * combined with a discriminator string that makes each pick-site unique.
 */
export function pickVariation<T>(pool: readonly T[], token: string, discriminator: string): T {
  const index = hashStr(`${token}:${discriminator}`) % pool.length;
  return pool[index] as T;
}

// ---------------------------------------------------------------------------
// Chord progression pools (interval-template approach)
// Each entry: [semitoneIntervalFromTonic, chordQualitySuffix]
// Transposed at call time → works for any key.
// ---------------------------------------------------------------------------

const NOTE_NAMES_GV = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

const NOTE_TO_SEMITONE_GV: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3,
  E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8,
  Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

function semitoneToNoteName(semitone: number): string {
  return NOTE_NAMES_GV[((semitone % 12) + 12) % 12] ?? 'C';
}

function buildProgression(template: [number, string][], tonicNote: string): string[] {
  const root = NOTE_TO_SEMITONE_GV[tonicNote] ?? 9;
  return template.map(([interval, quality]) => `${semitoneToNoteName(root + interval)}${quality}`);
}

// i-iv-VII-III  | i-VI-III-VII  | i-VII-VI-VII  | i-VI-III-VII simple
// i-V-iv-VII    | i-VII-VI-v   | ii°-V-i-iv    | i-iv-ii°-V
const MINOR_TEMPLATES: [number, string][][] = [
  [[0,'m7'],[5,'m7'],[10,'7'],[3,'maj7']],
  [[0,'m9'],[8,'maj7'],[3,'maj7'],[10,'7']],
  [[0,'m7'],[10,'7'],[8,'maj7'],[10,'7']],
  [[0,'m'],[8,''],[3,''],[10,'']],
  [[0,'m7'],[7,'7'],[5,'m7'],[10,'7']],
  [[0,'m'],[10,''],[8,''],[7,'m']],
  [[2,'m7b5'],[7,'7'],[0,'m7'],[5,'m7']],
  [[0,'m7'],[5,'m7'],[2,'m7b5'],[7,'7']],
];

// I-vi-ii-V  | I-V-vi-IV  | IV-iii-ii-V  | I-III7-vi-IV
// I-IV-V-I   | ii-V-I-VI  | I9-vi9-ii9-V13 | I-bVII-IV-I
const MAJOR_TEMPLATES: [number, string][][] = [
  [[0,'maj7'],[9,'m7'],[2,'m7'],[7,'7']],
  [[0,'maj7'],[7,'maj7'],[9,'m7'],[5,'maj7']],
  [[5,'maj7'],[4,'m7'],[2,'m7'],[7,'7']],
  [[0,'maj7'],[4,'7'],[9,'m7'],[5,'maj7']],
  [[0,'maj7'],[5,'maj7'],[7,'7'],[0,'maj7']],
  [[2,'m7'],[7,'7'],[0,'maj7'],[9,'7']],
  [[0,'maj9'],[9,'m9'],[2,'m9'],[7,'13']],
  [[0,''],[10,''],[5,''],[0,'']],
];

/**
 * Pick a chord progression from the style-specific pool, transposed to the
 * given tonic. Returns a concrete string array ready for parseChordSymbol().
 */
export function pickChordProgression(
  tonicNote: string,
  isMinor: boolean,
  token: string,
  style: GenerationStyle
): string[] {
  const templates = isMinor ? MINOR_TEMPLATES : MAJOR_TEMPLATES;
  const template = pickVariation(templates, token, `prog:${style}:${tonicNote}:${isMinor}`);
  return buildProgression(template, tonicNote);
}

// ---------------------------------------------------------------------------
// Drum pattern pools
// ---------------------------------------------------------------------------

export const KICK_PATTERN_POOLS: Record<ArrangementSection, number[][]> = {
  intro:  [[], [0], [0, 2], [0, 2.5]],
  verse:  [[0, 2.5], [0, 1.5, 2.75], [0, 2, 3], [0, 1.75, 2.75], [0, 1.5, 3], [0, 2.5, 3.5]],
  chorus: [[0, 1.5, 2.5, 3.25], [0, 0.75, 1.5, 2, 2.5, 3.25], [0, 1, 2, 3], [0, 1.5, 2, 3.25], [0, 0.5, 1.5, 2.5, 3]],
  bridge: [[0], [0, 2], [0, 2.5], [0, 1.5]],
  outro:  [[0], [0, 2.5], [0, 2], [0, 1.5, 2.5]],
};

export const SNARE_PATTERN_POOLS: Record<ArrangementSection, number[][]> = {
  intro:  [[], [1, 3], [2]],
  verse:  [[1, 3], [1, 2.75, 3], [1, 3.25], [1.5, 3], [1, 2.5, 3]],
  chorus: [[1, 3], [1, 2.75, 3], [1, 3.25], [0.75, 2, 3], [1, 2.5, 3], [1, 1.5, 3]],
  bridge: [[2], [1, 3], [2, 3], [1.5, 3]],
  outro:  [[3], [1, 3], [2], [1.5]],
};

export const HAT_PATTERN_POOLS: Record<ArrangementSection, number[][]> = {
  intro:  [[0, 1, 2, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 1, 2]],
  verse:  [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 1, 2, 3], [0, 0.5, 1, 2, 2.5, 3], [0, 0.75, 1.5, 2.25, 3], [0, 0.5, 1.5, 2, 3, 3.5]],
  chorus: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75], [0, 0.5, 1, 1.5, 2, 3, 3.5], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.75]],
  bridge: [[0, 2], [0, 0.5, 1.5, 2, 3, 3.5], [0, 1, 2, 3]],
  outro:  [[0, 1, 2, 3], [0, 2], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]],
};

// ---------------------------------------------------------------------------
// Melody phrase shapes
// Shapes define beat-offsets within a phrase window (bars).
// ---------------------------------------------------------------------------

/**
 * Expanded pool of melodic phrase shapes (ascending, descending,
 * call-response, arch, syncopated, etc.)
 */
export const MELODY_PHRASE_SHAPES: number[][] = [
  [0, 0.5, 1, 1.5],       // ascending quarter notes
  [0, 0.75, 1.25],         // ascending thirds
  [0, 0.5, 1.25, 1.75],   // call-response
  [0, 0.25, 0.75, 1.5],   // arch (up-down)
  [0, 0.5, 0.75, 1.5],    // oscillating
  [0, 1, 1.5, 1.75],      // late entry (call)
  [0, 0.5, 1],             // short 3-note
  [0, 0.25, 1, 1.5],      // dotted syncopation
  [0, 0.33, 0.66, 1.33],  // triplet feel
  [0, 0.5, 1, 1.75],      // descending tail
];

/**
 * Pick a melody phrase shape using the generation token.
 */
export function pickMelodyShape(token: string, discriminator: string): number[] {
  return pickVariation(MELODY_PHRASE_SHAPES, token, `melody-shape:${discriminator}`);
}

// ---------------------------------------------------------------------------
// Section length variation
// ---------------------------------------------------------------------------

/** Optional length choices per section (bars). Picked with the generation token. */
export const SECTION_LENGTH_OPTIONS: Partial<Record<ArrangementSection, number[]>> = {
  intro:  [4, 8],
  verse:  [8, 12],
  chorus: [8, 16],
  bridge: [4, 8],
  outro:  [4, 8],
};
