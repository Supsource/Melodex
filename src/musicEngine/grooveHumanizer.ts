import type { MidiNoteEvent } from '../common/types';
import type { TrackRole } from '../common/types';

export type GroovePatternType = 'alternating' | 'syncopated' | 'loose' | 'minimal' | 'drive';

export interface GrooveHumanizerOptions {
  seed?: string;
  velocityVariation?: number;
  timingVariation?: number;
  swing?: number;
  role?: TrackRole;
  patternType?: GroovePatternType;
  barNumber?: number;
  enableAccents?: boolean;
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

export function deterministicBoolean(seed: string, probability: number): boolean {
  return deterministicUnit(seed) < probability;
}

function isOffbeat(time: number): boolean {
  const eighthNotes = Math.round(time * 8);
  return Math.abs(time * 8 - eighthNotes) < 0.002 && eighthNotes % 2 === 1;
}

function isDownbeat(time: number): boolean {
  const quarterNote = Math.round(time * 4);
  return Math.abs(time * 4 - quarterNote) < 0.002;
}

function isBarStart(time: number): boolean {
  return Math.abs(time - Math.round(time)) < 0.005;
}

function isEighthBeat(time: number): boolean {
  const eighthNote = Math.round(time * 8);
  return Math.abs(time * 8 - eighthNote) < 0.002;
}

function getBeatPosition(time: number): number {
  const eighthNote = Math.round(time * 8);
  return eighthNote % 8;
}

function getBarPosition(time: number): number {
  return Math.round(time);
}

function createPatternSeed(seedBase: string, barNumber: number): string {
  return `${seedBase}:bar${barNumber}`;
}

function getSwingOffset(time: number, swingAmount: number): number {
  const beatPos = getBeatPosition(time);
  if (beatPos % 2 === 1) {
    return swingAmount * 0.012;
  }
  return 0;
}

function getTimingOffset(
  seed: string,
  patternType: GroovePatternType,
  beatPosition: number,
  barPosition: number,
  timingVariation: number
): number {
  switch (patternType) {
    case 'alternating': {
      const isStrongBeat = beatPosition === 0 || beatPosition === 4;
      return isStrongBeat ? -timingVariation * 0.3 : timingVariation * 0.5;
    }
    case 'syncopated': {
      const isSyncopatedBeat = beatPosition === 1 || beatPosition === 5;
      return isSyncopatedBeat ? timingVariation * 0.8 : -timingVariation * 0.2;
    }
    case 'loose': {
      const phaseSeed = `${seed}:${barPosition}`;
      return deterministicRange(phaseSeed, -timingVariation * 0.5, timingVariation * 0.5);
    }
    case 'drive': {
      return beatPosition % 2 === 0 ? -timingVariation * 0.2 : timingVariation * 0.6;
    }
    case 'minimal':
    default:
      return deterministicRange(`${seed}:${beatPosition}`, -timingVariation * 0.3, timingVariation * 0.3);
  }
}

function getVelocityOffset(
  seed: string,
  patternType: GroovePatternType,
  beatPosition: number,
  barPosition: number,
  velocityVariation: number,
  enableAccents: boolean
): number {
  if (enableAccents) {
    const isDownbeatAccent = beatPosition === 0 || beatPosition === 4;
    if (isDownbeatAccent) {
      return velocityVariation * 0.8;
    }
    const isOffbeat = beatPosition === 1 || beatPosition === 5;
    if (isOffbeat) {
      return -velocityVariation * 0.5;
    }
  }

  switch (patternType) {
    case 'alternating': {
      const isStrongBeat = beatPosition === 0 || beatPosition === 4;
      return isStrongBeat ? velocityVariation * 0.6 : -velocityVariation * 0.4;
    }
    case 'syncopated': {
      if (beatPosition % 2 === 0) {
        return velocityVariation * 0.5;
      }
      return -velocityVariation * 0.3;
    }
    case 'loose': {
      return deterministicRange(`${seed}:v:${barPosition}:${beatPosition}`, -velocityVariation, velocityVariation);
    }
    case 'drive': {
      return beatPosition % 2 === 0 ? velocityVariation * 0.7 : -velocityVariation * 0.2;
    }
    case 'minimal':
    default:
      return deterministicRange(`${seed}:${beatPosition}`, -velocityVariation * 0.5, velocityVariation * 0.5);
  }
}

function getPatternTypeForRole(role?: TrackRole, barNumber: number = 0): GroovePatternType {
  switch (role) {
    case 'rhythm':
    case 'drums':
      return barNumber % 2 === 0 ? 'alternating' : 'drive';
    case 'bass':
      return 'syncopated';
    case 'melody':
    case 'lead':
      return 'loose';
    case 'harmony':
      return 'minimal';
    case 'texture':
    case 'fx':
      return 'minimal';
    default:
      return 'loose';
  }
}

function getRoleTimingVariation(role?: TrackRole): number {
  switch (role) {
    case 'rhythm':
    case 'drums':
      return 0.025;
    case 'bass':
      return 0.018;
    case 'melody':
    case 'lead':
      return 0.008;
    case 'harmony':
      return 0.012;
    case 'texture':
    case 'fx':
      return 0.005;
    default:
      return 0.012;
  }
}

function getRoleVelocityVariation(role?: TrackRole): number {
  switch (role) {
    case 'rhythm':
    case 'drums':
      return 0.15;
    case 'bass':
      return 0.12;
    case 'melody':
    case 'lead':
      return 0.06;
    case 'harmony':
      return 0.08;
    case 'texture':
    case 'fx':
      return 0.04;
    default:
      return 0.08;
  }
}

function getRoleSwing(role?: TrackRole): number {
  switch (role) {
    case 'rhythm':
    case 'drums':
      return 0.15;
    case 'bass':
      return 0.08;
    case 'melody':
    case 'lead':
      return 0.02;
    case 'harmony':
      return 0.03;
    case 'texture':
    case 'fx':
      return 0;
    default:
      return 0.05;
  }
}

function shouldEnableAccents(role?: TrackRole): boolean {
  switch (role) {
    case 'rhythm':
    case 'drums':
      return true;
    case 'bass':
      return true;
    default:
      return false;
  }
}

export function applyGrooveHumanization(
  notes: MidiNoteEvent[],
  options: GrooveHumanizerOptions = {}
): MidiNoteEvent[] {
  const role = options.role;
  const barNumber = options.barNumber ?? 0;
  
  const patternType = options.patternType ?? getPatternTypeForRole(role, barNumber);
  const timingVariation = options.timingVariation ?? getRoleTimingVariation(role);
  const velocityVariation = options.velocityVariation ?? getRoleVelocityVariation(role);
  const swingAmount = options.swing ?? getRoleSwing(role);
  const enableAccents = options.enableAccents ?? shouldEnableAccents(role);
  const seedBase = options.seed ?? 'groove';

  const patternSeed = createPatternSeed(seedBase, barNumber);

  return notes
    .map((noteEvent) => {
      const beatPosition = getBeatPosition(noteEvent.time);
      const barPosition = getBarPosition(noteEvent.time);
      const noteSeed = `${patternSeed}:${noteEvent.midi}:${Math.round(noteEvent.time * 1000)}`;

      const timingOffset = getTimingOffset(
        noteSeed,
        patternType,
        beatPosition,
        barPosition,
        timingVariation
      );

      const swingOffset = getSwingOffset(noteEvent.time, swingAmount);
      
      const velocityOffset = getVelocityOffset(
        noteSeed,
        patternType,
        beatPosition,
        barPosition,
        velocityVariation,
        enableAccents
      );

      return {
        ...noteEvent,
        time: roundTo(Math.max(0, noteEvent.time + timingOffset + swingOffset), 0.001),
        velocity: roundTo(clamp(noteEvent.velocity + velocityOffset, 0.12, 1), 0.001)
      };
    })
    .sort((left, right) => left.time - right.time || left.midi - right.midi);
}

export function applySwing(
  notes: MidiNoteEvent[],
  swingAmount: number,
  seed?: string
): MidiNoteEvent[] {
  const seedBase = seed ?? 'swing';
  
  return notes.map((noteEvent, index) => {
    const isOffBeat = getBeatPosition(noteEvent.time) % 2 === 1;
    const noteSeed = `${seedBase}:${index}:${Math.round(noteEvent.time * 1000)}`;
    
    const swingOffset = isOffBeat 
      ? deterministicRange(noteSeed, swingAmount * 0.008, swingAmount * 0.016)
      : 0;

    return {
      ...noteEvent,
      time: roundTo(Math.max(0, noteEvent.time + swingOffset), 0.001)
    };
  }).sort((a, b) => a.time - b.time || a.midi - b.midi);
}

export function applyMicrotiming(
  notes: MidiNoteEvent[],
  amount: number,
  seed?: string
): MidiNoteEvent[] {
  const seedBase = seed ?? 'microtiming';
  
  return notes.map((noteEvent, index) => {
    const beatPosition = getBeatPosition(noteEvent.time);
    const barPosition = getBarPosition(noteEvent.time);
    const noteSeed = `${seedBase}:bar${barPosition}:beat${beatPosition}:${index}`;
    
    const timingOffset = deterministicRange(noteSeed, -amount, amount);

    return {
      ...noteEvent,
      time: roundTo(Math.max(0, noteEvent.time + timingOffset), 0.001)
    };
  }).sort((a, b) => a.time - b.time || a.midi - b.midi);
}

export function applyVelocityHumanization(
  notes: MidiNoteEvent[],
  variation: number,
  seed?: string,
  accents: boolean = true
): MidiNoteEvent[] {
  const seedBase = seed ?? 'velocity';
  
  return notes.map((noteEvent, index) => {
    const beatPosition = getBeatPosition(noteEvent.time);
    const barPosition = getBarPosition(noteEvent.time);
    const noteSeed = `${seedBase}:bar${barPosition}:beat${beatPosition}:${index}`;
    
    let velocityOffset = deterministicRange(noteSeed, -variation, variation);
    
    if (accents) {
      const isDownbeat = beatPosition === 0 || beatPosition === 4;
      if (isDownbeat) {
        velocityOffset += variation * 0.6;
      } else if (beatPosition === 1 || beatPosition === 5) {
        velocityOffset -= variation * 0.4;
      }
    }

    return {
      ...noteEvent,
      velocity: roundTo(clamp(noteEvent.velocity + velocityOffset, 0.12, 1), 0.001)
    };
  }).sort((a, b) => a.time - b.time || a.midi - b.midi);
}