import type { NormalizedAttribute } from '../primitives/ranges';

/**
 * Primary rhythmic feel categories for genres.
 * Prefer these discrete labels together with {@link GenreDefinition.swing}.
 */
export type RhythmicFeel =
  | 'straight'
  | 'swing'
  | 'shuffle'
  | 'syncopated'
  | 'half_time'
  | 'double_time'
  | 'rubato'
  | 'other';

/**
 * Harmonic stylistic tendencies for a genre—continuous biases, not chord lists.
 */
export interface HarmonicTendency {
  /** Preference for diatonic harmony: `0` = rarely, `1` = strongly. */
  diatonicBias: NormalizedAttribute;
  /** Use of chromaticism / non-diatonic color. */
  chromaticism: NormalizedAttribute;
  /** Modality / modal interchange preference. */
  modality: NormalizedAttribute;
  /** Typical harmonic tension / dissonance appetite. */
  tensionPreference: NormalizedAttribute;
  /** Extended tertian / jazz-style harmony preference. */
  extensionPreference?: NormalizedAttribute;
}

/**
 * Groove / pocket characteristics independent of absolute tempo.
 */
export interface GrooveCharacteristics {
  /** How far behind/ahead of the grid the pocket sits: `0.5` = centered. */
  pocket: NormalizedAttribute;
  /** Syncopation amount: `0` = on-beat, `1` = heavily syncopated. */
  syncopation: NormalizedAttribute;
  /** Emphasis on backbeat (2 and 4 in 4/4): `0` = none, `1` = strong. */
  backbeatEmphasis: NormalizedAttribute;
  /**
   * Dominant subdivision feel relative to the beat
   * (e.g. `0.5` = eighths, `0.25` = sixteenths)—informational.
   */
  subdivision?: number;
}

/**
 * Typical dynamic envelope for a genre.
 */
export interface DynamicsProfile {
  /** Soft end of typical dynamic range `[0, 1]`. */
  typicalMin: NormalizedAttribute;
  /** Loud end of typical dynamic range `[0, 1]`. */
  typicalMax: NormalizedAttribute;
  /** Expected contrast between soft and loud passages. */
  contrast: NormalizedAttribute;
}
