import type { TrackType } from '../common/types';

/**
 * Instrument role assignments used by the section instrumentation engine.
 *
 * Categories:
 *   rhythm  - Percussive time-keepers (drums, percussion)
 *   low     - Low-frequency bass layer (bass only – always exactly one)
 *   harmony - Chordal harmonic instruments (capped at maxHarmonyLayers = 2)
 *   melody  - Single-voice melodic instruments (capped at maxMelodyLayers = 1)
 *   texture - Atmospheric / FX colouring (capped at 1)
 */
export const instrumentRoles = {
  rhythm:  ['drums', 'percussion'] as const,
  low:     ['bass'] as const,
  harmony: ['piano', 'pads', 'strings', 'guitar', 'ambient'] as const,
  melody:  ['lead', 'strings', 'synth'] as const,
  texture: ['ambient', 'fx'] as const
} as const satisfies Record<string, readonly TrackType[]>;

export type InstrumentRole = keyof typeof instrumentRoles;

function hashSeed(seed: string): number {
  let hash = 2166136261;

  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

export function getInstrumentsForRole(role: InstrumentRole): TrackType[] {
  return [...instrumentRoles[role]];
}

export function getRandomInstrumentFromRole(role: InstrumentRole, seed: string = role): TrackType {
  const instruments = instrumentRoles[role];
  const index = hashSeed(seed) % instruments.length;
  return instruments[index] ?? instruments[0];
}
