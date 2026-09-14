import type { PhraseNote } from './motif';

export type ArticulationType = 'legato' | 'staccato' | 'tenuto' | 'accent' | 'ghost' | 'normal';

export interface PerformedNote extends PhraseNote {
  timingOffset: number; // exact microtiming offset in beats
  velocityOffset: number; // velocity variation applied
  articulation: ArticulationType;
  swingOffset: number; // swing shift applied
  microtiming: number; // fine microtiming jitter
  phraseBreathing: number; // breath shortening applied to duration
  barIndex: number;
}

export interface PerformanceContext {
  instrument?: string | undefined;
  genre?: string | undefined;
  section?: string | undefined;
  energy?: number | undefined; // 0-100 or 0-1
  seed?: string | number | undefined;
}

/** Compact, seedable performance recipe persisted with the intent / project. */
export interface TrackPerformanceHints {
  grooveIntensity: number;
  ghostDensity: number;
  fillProbability: number;
}

export interface PerformancePlan {
  seed: string;
  genre: string;
  dynamicArc?: 'lift_to_chorus' | 'flat' | 'crescendo';
  tracks?: Record<string, TrackPerformanceHints>;
}
