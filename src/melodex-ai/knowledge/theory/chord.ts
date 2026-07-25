import type { ChordId, IntervalId } from '../primitives/ids';
import type { Semitones } from '../primitives/ranges';

/**
 * Closed set of common chord qualities for indexing and retrieval.
 * Extended / custom chords may use {@link ChordQuality.Other} plus intervals.
 */
export enum ChordQuality {
  Major = 'major',
  Minor = 'minor',
  Diminished = 'diminished',
  Augmented = 'augmented',
  Dominant = 'dominant',
  Suspended = 'suspended',
  HalfDiminished = 'half_diminished',
  Power = 'power',
  Other = 'other',
}

/**
 * Common harmonic functions relative to a key (Roman-numeral thinking).
 */
export enum HarmonicFunction {
  Tonic = 'tonic',
  Subdominant = 'subdominant',
  Dominant = 'dominant',
  Predominant = 'predominant',
  Mediant = 'mediant',
  Submediant = 'submediant',
  LeadingTone = 'leading_tone',
  Other = 'other',
}

/**
 * Abstract chord type (root-relative)—not an instance in a project timeline.
 *
 * Structure is defined by intervals or semitone offsets from the root.
 */
export interface ChordDefinition {
  id: ChordId;
  /** Symbol template without root, e.g. `maj7`, `m9`, `7b9`. */
  symbol: string;
  name: string;
  quality: ChordQuality;
  /**
   * Pitch intervals from the root in semitones, e.g. major triad `[0, 4, 7]`.
   * Prefer this for computation; {@link intervalIds} is optional naming.
   */
  intervalsFromRoot: Semitones[];
  /** Optional named interval IDs corresponding to chord tones / tensions. */
  intervalIds?: IntervalId[];
  /** Extensions / tensions commonly associated (e.g. 9, 11, 13) in semitones from root. */
  tensions?: Semitones[];
  /** Typical harmonic functions this quality fulfills. */
  commonFunctions?: HarmonicFunction[];
  description?: string;
}
