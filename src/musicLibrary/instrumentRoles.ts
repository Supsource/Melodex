import type { TrackType } from '../common/types';

export const instrumentRoles = {
  rhythm: ['drums', 'percussion'],
  low: ['bass'],
  harmony: ['piano', 'pads', 'guitar'],
  melody: ['lead', 'strings'],
  texture: ['ambient', 'fx']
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
