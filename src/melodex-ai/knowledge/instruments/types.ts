import type { InstrumentId } from '../primitives/ids';
import type { MidiNoteRange, MidiProgram } from '../primitives/ranges';
import type { InstrumentFamily } from './family';

/**
 * Canonical instrument node—self-describing attributes only.
 *
 * Roles, genres, and techniques this instrument relates to live exclusively
 * in the knowledge graph (`instrument_supports_role`,
 * `instrument_suitable_for_genre`, `instrument_supports_technique`).
 *
 * Canonical ID example: `instrument.piano.grand`.
 * This type must not reference DAW tracks, patches, or MusicProject entities.
 */
export interface InstrumentDefinition {
  id: InstrumentId;
  /** Display name, e.g. "Acoustic Grand Piano". Never used as the ID. */
  name: string;
  family: InstrumentFamily;

  /**
   * Physically playable or MIDI-addressable pitch span (inclusive).
   * May exceed what arrangers normally write.
   */
  playableRange: MidiNoteRange;

  /**
   * Idiomatic / comfortable writing range for typical musical use.
   * Should be a subset of (or equal to) {@link playableRange}.
   */
  comfortableRange: MidiNoteRange;

  /**
   * GM program number in `[0, 127]`, or `null` when the instrument is not
   * General MIDI–addressable (custom / ethnic / hybrid).
   */
  midiProgram: MidiProgram | null;

  /**
   * Maximum simultaneous voices. Use `'unlimited'` for instruments that are
   * effectively unconstrained in digital contexts (e.g. many synths).
   */
  polyphony: number | 'unlimited';

  /** True for unpitched / kit-oriented percussion instruments. */
  isPercussion: boolean;

  /** Alternate names / search aliases (not identity). */
  aliases?: string[];

  /** Free-form description for documentation and retrieval. */
  description?: string;
}
