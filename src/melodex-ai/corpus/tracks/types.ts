import type { InstrumentId } from '../../knowledge/primitives/ids';
import type { MusicalRole } from '../../knowledge/roles/types';
import type { NormalizedAttribute } from '../../knowledge/primitives/ranges';
import type { TrackId } from '../primitives/ids';

/**
 * Lightweight mix snapshot for a track (not a full mixer graph).
 * Deep FX graphs belong in future extensions or DAW adapters.
 */
export interface TrackMixSnapshot {
  /** Gain in decibels. */
  gainDb?: number;
  /** Stereo pan in `[-1, 1]` (left…right). */
  pan?: number;
  mute?: boolean;
  solo?: boolean;
}

/**
 * A corpus track—routing and knowledge refs only.
 * Notes live on clips; tracks never own a note stream.
 */
export interface CorpusTrack {
  id: TrackId;
  /** Display name—not identity. */
  name: string;
  /** Knowledge role identity, e.g. `role.harmony`. */
  role: MusicalRole;
  /**
   * Knowledge instrument id, or `null` when unassigned / audio-only without mapping.
   */
  instrumentId: InstrumentId | null;
  /** Stable ordering index among tracks (ascending). */
  order: number;
  mix?: TrackMixSnapshot;
  /**
   * Optional default technique intensity hint for generation `[0, 1]`.
   * Not a knowledge dump—prefer clip `techniqueIds` for performance detail.
   */
  defaultIntensity?: NormalizedAttribute;
  description?: string;
}
