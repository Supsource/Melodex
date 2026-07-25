import type { GenreId } from '../primitives/ids';
import type { NormalizedAttribute, TempoRange } from '../primitives/ranges';
import type {
  DynamicsProfile,
  GrooveCharacteristics,
  HarmonicTendency,
  RhythmicFeel,
} from './characteristics';

/**
 * Genre as a bundle of musical characteristics—not merely a display name.
 *
 * Self-describing only: instruments, techniques, moods, and related genres
 * are knowledge-graph edges (`instrument_suitable_for_genre`,
 * `genre_commonly_uses_technique`, `genre_evokes_mood`, etc.).
 *
 * Canonical ID example: `genre.lofi`.
 */
export interface GenreDefinition {
  id: GenreId;
  /** Display label only—never used as the ID. */
  name: string;
  /** Typical tempo span for authentic performances of this genre. */
  tempoRange: TempoRange;
  rhythmicFeel: RhythmicFeel;
  harmonicTendencies: HarmonicTendency;
  /** Overall textural density: `0` = sparse, `1` = dense. */
  density: NormalizedAttribute;
  groove: GrooveCharacteristics;
  /**
   * Swing amount: `0` = straight eighths, `1` = maximally swung.
   * Complements {@link rhythmicFeel}.
   */
  swing: NormalizedAttribute;
  dynamics: DynamicsProfile;
  description?: string;
}
