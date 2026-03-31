import type { MidiNoteEvent } from '../common/types';

export interface GrooveHumanizerOptions {
  seed?: string;
  velocityVariation?: number;
  timingVariation?: number;
  swing?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function roundTo(value: number, precision: number): number {
  return Math.round(value / precision) * precision;
}

function hashSeed(seed: string): number {
  let hash = 2166136261;

  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

export function deterministicUnit(seed: string): number {
  return hashSeed(seed) / 4294967295;
}

export function deterministicRange(seed: string, min: number, max: number): number {
  return min + deterministicUnit(seed) * (max - min);
}

function isOffbeat(time: number): boolean {
  const eighthNotes = Math.round(time * 8);
  return Math.abs(time * 8 - eighthNotes) < 0.002 && eighthNotes % 2 === 1;
}

export function applyGrooveHumanization(
  notes: MidiNoteEvent[],
  options: GrooveHumanizerOptions = {}
): MidiNoteEvent[] {
  const velocityVariation = options.velocityVariation ?? 0.05;
  const timingVariation = options.timingVariation ?? 0.012;
  const swing = options.swing ?? 0;
  const seedBase = options.seed ?? 'groove';

  return notes
    .map((noteEvent, index) => {
      const noteSeed = `${seedBase}:${index}:${noteEvent.midi}:${Math.round(noteEvent.time * 1000)}:${Math.round(noteEvent.duration * 1000)}`;
      const velocityOffset = deterministicRange(`${noteSeed}:velocity`, -velocityVariation, velocityVariation);
      const timingOffset = deterministicRange(`${noteSeed}:timing`, -timingVariation, timingVariation);
      const swingOffset = isOffbeat(noteEvent.time) ? swing * 0.012 : 0;

      return {
        ...noteEvent,
        time: roundTo(Math.max(0, noteEvent.time + timingOffset + swingOffset), 0.001),
        velocity: roundTo(clamp(noteEvent.velocity + velocityOffset, 0.12, 1), 0.001)
      };
    })
    .sort((left, right) => left.time - right.time || left.midi - right.midi);
}
