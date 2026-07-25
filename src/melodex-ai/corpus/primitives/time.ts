/**
 * Musical time primitives for the corpus document.
 *
 * All placement uses ticks. Absolute wall-clock time is never part of the
 * canonical schema—derive it from tempo spans when needed downstream.
 */

/** Pulses (ticks) per quarter note for the document. Typical values: 480, 960. */
export type Ppq = number;

/**
 * Discrete musical time unit relative to document {@link Ppq}.
 * Non-negative integer in well-formed documents.
 */
export type Tick = number;

/** Inclusive musical span in ticks. */
export interface MusicalTimeSpan {
  startTick: Tick;
  /** Duration in ticks; must be > 0 for non-empty spans. */
  lengthTicks: Tick;
}

/**
 * Optional beat-oriented hint for UIs (not authoritative—ticks are).
 * `beat` is zero-based within the bar unless documented otherwise by consumers.
 */
export interface BeatPosition {
  bar: number;
  beat: number;
  /** Fraction of a beat in `[0, 1)`, when needed. */
  fraction?: number;
}
