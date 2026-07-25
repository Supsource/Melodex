/**
 * Shared numeric / range primitives for musical knowledge entities.
 */

declare const __normalizedBrand: unique symbol;

/**
 * MIDI note number in the closed range `[0, 127]`.
 * Contract is documented; runtime clamping is the consumer's responsibility.
 */
export type MidiNoteNumber = number;

/**
 * General MIDI program change in `[0, 127]`.
 * Use `null` on instruments that are not GM-addressable.
 */
export type MidiProgram = number;

/**
 * Inclusive MIDI pitch span.
 *
 * On instruments: `playableRange` is physically / MIDI-possible notes;
 * `comfortableRange` is the idiomatic writing range.
 */
export interface MidiNoteRange {
  /** Inclusive lowest MIDI note. */
  min: MidiNoteNumber;
  /** Inclusive highest MIDI note. */
  max: MidiNoteNumber;
}

/** Inclusive BPM span for genres, moods, or stylistic profiles. */
export interface TempoRange {
  minBpm: number;
  maxBpm: number;
}

/**
 * Unit interval in `[0, 1]` for musical attributes and affinities.
 *
 * Branded so embeddings and affinity math cannot silently accept BPM,
 * MIDI velocity, or 0–100 scales. Construct only via
 * {@link asNormalizedAttribute} / {@link clampToNormalizedAttribute}.
 *
 * Semantic contract: `0` = minimum / absent, `1` = maximum / full.
 */
export type NormalizedAttribute = number & {
  readonly [__normalizedBrand]: 'NormalizedAttribute';
};

const NORMALIZED_EPS = 1e-9;

/**
 * Asserts `value` is in `[0, 1]` and brands it.
 * @throws {RangeError} when outside the unit interval
 */
export function asNormalizedAttribute(value: number): NormalizedAttribute {
  if (!Number.isFinite(value) || value < -NORMALIZED_EPS || value > 1 + NORMALIZED_EPS) {
    throw new RangeError(
      `NormalizedAttribute must be in [0, 1]; received ${String(value)}`
    );
  }
  const clamped = Math.min(1, Math.max(0, value));
  return clamped as NormalizedAttribute;
}

/**
 * Clamps any finite number into `[0, 1]` and brands it.
 * Prefer {@link asNormalizedAttribute} when the input is already expected to be normalized.
 */
export function clampToNormalizedAttribute(value: number): NormalizedAttribute {
  if (!Number.isFinite(value)) {
    throw new RangeError(
      `NormalizedAttribute requires a finite number; received ${String(value)}`
    );
  }
  return Math.min(1, Math.max(0, value)) as NormalizedAttribute;
}

/** Pitch-class in `[0, 11]` where `0` is C (or tonic-relative when noted). */
export type PitchClass = number;

/** Interval size in equal-tempered semitones (may be negative for descending). */
export type Semitones = number;
