import type { GenreId, MoodId } from '../../knowledge/primitives/ids';

/**
 * Human-facing and retrieval metadata for a corpus document.
 * Musical style is expressed via Knowledge Layer IDs only.
 */
export interface CorpusMetadata {
  /** Display title—never used as document identity. */
  title: string;
  /** Optional subtitle / short description. */
  description?: string;
  /** Knowledge genre IDs associated with this project. */
  genreIds?: GenreId[];
  /** Knowledge mood IDs associated with this project. */
  moodIds?: MoodId[];
  /** Free-form tags for search / dataset filtering (not knowledge ontology). */
  tags?: string[];
  /** BCP 47 locale when lyrics or textual annotations exist. */
  locale?: string;
}
