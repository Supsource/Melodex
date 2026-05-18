/**
 * MotifPropagator
 *
 * Tracks melodic/hythmic patterns generated per role per section type, so
 * repeated sections (verse 1 → verse 2, chorus 1 → chorus 2) carry forward
 * and evolve the same musical DNA instead of regenerating from scratch.
 *
 * A "motif" here is a lightweight signature — an interval pattern and a rhythm
 * pattern — that describes what a given role played in a given section. When
 * the same section type appears again, the propagator returns a deterministic
 * variation of the original motif rather than a completely new one.
 */

import { deterministicUnit } from './grooveHumanizer';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MotifSignature {
  intervals: number[];
  rhythm: number[];
}

export type MotifVariation = 'repeat' | 'sequence' | 'invert' | 'retrograde' | 'fragment' | 'augment' | 'diminish';

// ---------------------------------------------------------------------------
// Propagator
// ---------------------------------------------------------------------------

export class MotifPropagator {
  /** key: `${role}:${sectionType}`  value: the last-generated motif */
  private memory = new Map<string, MotifSignature>();

  /** key: `${role}:${sectionType}`  value: count of times this section has appeared */
  private occurrenceCount = new Map<string, number>();

  /**
   * Retrieve the most recent motif for a role+section combination.
   * Returns null if no motif has been stored yet (first occurrence).
   */
  getMotif(role: string, section: string): MotifSignature | null {
    return this.memory.get(`${role}:${section}`) ?? null;
  }

  /**
   * Store a motif after generation.
   */
  storeMotif(role: string, section: string, intervals: number[], rhythm: number[]): void {
    this.memory.set(`${role}:${section}`, { intervals: [...intervals], rhythm: [...rhythm] });
    const key = `${role}:${section}`;
    this.occurrenceCount.set(key, (this.occurrenceCount.get(key) ?? 0) + 1);
  }

  /**
   * Get the occurrence index for this role+section (0-based).
   */
  getOccurrence(role: string, section: string): number {
    return this.occurrenceCount.get(`${role}:${section}`) ?? 0;
  }

  /**
   * Get a varied motif for the next occurrence of a section.
   * Returns the original motif with a deterministic variation applied.
   * Returns null if no previous motif exists.
   */
  getNextMotif(role: string, section: string, phase: string, seed: string): { motif: MotifSignature; variation: MotifVariation } | null {
    const prev = this.getMotif(role, section);
    if (!prev) return null;

    const occurrence = this.getOccurrence(role, section);
    const variation = pickVariationForPhase(phase, occurrence, seed);
    const varied = applyVariation(prev, variation, seed);
    return { motif: varied, variation };
  }

  /** Clear all stored data. Called at start of each generateSongStructure. */
  clear(): void {
    this.memory.clear();
    this.occurrenceCount.clear();
  }
}

// ---------------------------------------------------------------------------
// Variation helpers
// ---------------------------------------------------------------------------

function pickVariationForPhase(phase: string, occurrence: number, seed: string): MotifVariation {
  if (occurrence === 0) return 'repeat';

  const r = deterministicUnit(`${seed}:motif-var:${occurrence}`);
  switch (phase) {
    case 'introduce':
      return 'repeat';
    case 'develop':
      if (r < 0.33) return 'sequence';
      if (r < 0.66) return 'fragment';
      return 'invert';
    case 'climax':
      if (r < 0.5) return 'augment';
      return 'sequence';
    case 'contrast':
      if (r < 0.4) return 'invert';
      if (r < 0.7) return 'retrograde';
      return 'fragment';
    case 'resolve':
      return 'diminish';
    default:
      return 'repeat';
  }
}

function applyVariation(motif: MotifSignature, variation: MotifVariation, seed: string): MotifSignature {
  const intLen = motif.intervals.length;
  const rhyLen = motif.rhythm.length;
  const transposeShift = Math.floor(deterministicUnit(`${seed}:transpose:${variation}`) * 5) - 2; // -2 to +2 semitones

  switch (variation) {
    case 'repeat':
      return { intervals: [...motif.intervals], rhythm: [...motif.rhythm] };

    case 'sequence': {
      // Transpose all intervals by a small amount
      const shifted = motif.intervals.map((iv) => iv + transposeShift);
      return { intervals: shifted, rhythm: [...motif.rhythm] };
    }

    case 'invert': {
      // Invert around the first note
      const base = motif.intervals[0] ?? 0;
      const inverted = motif.intervals.map((iv) => base - (iv - base));
      return { intervals: inverted, rhythm: [...motif.rhythm] };
    }

    case 'retrograde': {
      // Reverse the pattern
      return {
        intervals: [...motif.intervals].reverse(),
        rhythm: [...motif.rhythm].reverse(),
      };
    }

    case 'fragment': {
      // Take first half
      const half = Math.max(1, Math.floor(intLen / 2));
      return {
        intervals: motif.intervals.slice(0, half),
        rhythm: motif.rhythm.slice(0, Math.max(1, Math.floor(rhyLen / 2))),
      };
    }

    case 'augment': {
      // Double all rhythm values (slower)
      return {
        intervals: [...motif.intervals],
        rhythm: motif.rhythm.flatMap((r) => [r * 2]),
      };
    }

    case 'diminish': {
      // Halve all rhythm values (faster)
      return {
        intervals: motif.intervals.length > 2
          ? motif.intervals.filter((_, i) => i % 2 === 0)
          : [...motif.intervals],
        rhythm: motif.rhythm
          .filter((_, i) => i % 2 === 0)
          .map((r) => r / 2),
      };
    }

    default:
      return { intervals: [...motif.intervals], rhythm: [...motif.rhythm] };
  }
}
