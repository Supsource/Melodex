import type { ChordId, KeyId, ScaleId } from '../../knowledge/primitives/ids';
import type { PitchClass } from '../../knowledge/primitives/ranges';
import type { HarmonySpanId } from '../primitives/ids';
import type { MusicalTimeSpan } from '../primitives/time';

/**
 * One harmony interval on the document timeline.
 * Chord / key / scale **types** are Knowledge IDs; root is instance data.
 */
export interface HarmonySpan {
  id: HarmonySpanId;
  span: MusicalTimeSpan;
  keyId?: KeyId;
  scaleId?: ScaleId;
  /** Chord quality / type from Knowledge Layer, e.g. `chord.maj7`. */
  chordId?: ChordId;
  /** Root pitch-class when a chord instance is stated (`0` = C). */
  root?: PitchClass;
  /**
   * Optional roman-numeral or function annotation for display / NLP.
   * Not a substitute for {@link chordId}.
   */
  romanOrFunction?: string;
}

/**
 * Project harmony timeline—separate from clip note data so models can
 * condition on harmony without parsing MIDI.
 */
export interface HarmonyTimeline {
  spans: readonly HarmonySpan[];
}

/** @deprecated Alias — prefer {@link HarmonySpan}. */
export type ChordOccurrence = HarmonySpan;
