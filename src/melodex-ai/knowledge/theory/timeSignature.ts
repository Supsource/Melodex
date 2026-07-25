import type { TimeSignatureId } from '../primitives/ids';

/**
 * Meter feel classification for time signatures.
 */
export enum MeterFeel {
  Simple = 'simple',
  Compound = 'compound',
  Complex = 'complex',
  Irregular = 'irregular',
}

/**
 * Abstract time-signature definition (not a timeline transport event).
 */
export interface TimeSignatureDefinition {
  id: TimeSignatureId;
  /** Beats per bar (numerator). */
  numerator: number;
  /** Note value that gets the beat (denominator: 1, 2, 4, 8, 16, …). */
  denominator: number;
  meterFeel: MeterFeel;
  /**
   * Common pulse subdivision hint in fractions of a beat
   * (e.g. `0.25` = sixteenth relative to the beat).
   */
  commonPulseSubdivision?: number;
  /** Display label, e.g. `4/4`, `6/8`. */
  label?: string;
  description?: string;
}
