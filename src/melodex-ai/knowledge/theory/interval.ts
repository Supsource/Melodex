import type { IntervalId } from '../primitives/ids';
import type { Semitones } from '../primitives/ranges';

/**
 * Interval quality for diatonic / chromatic naming.
 * Closed vocabulary for schema stability.
 */
export enum IntervalQuality {
  Perfect = 'perfect',
  Major = 'major',
  Minor = 'minor',
  Augmented = 'augmented',
  Diminished = 'diminished',
  DoublyAugmented = 'doubly_augmented',
  DoublyDiminished = 'doubly_diminished',
}

/**
 * Abstract interval definition (pitch-class / semitone math—not a MIDI event).
 */
export interface IntervalDefinition {
  id: IntervalId;
  /** Short symbol, e.g. `P5`, `m3`, `A4`. */
  shortName: string;
  /** Display name, e.g. "Perfect Fifth". */
  name: string;
  /** Size in equal-tempered semitones (absolute; direction is separate). */
  semitones: Semitones;
  quality: IntervalQuality;
  /** Diatonic number (1 = unison, 2 = second, …). */
  diatonicNumber: number;
  /** ID of the inversion interval, when defined. */
  inversionId?: IntervalId;
}
