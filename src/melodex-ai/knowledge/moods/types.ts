import type { MoodId } from '../primitives/ids';
import type { MoodAttributeVector } from './dimensions';

/**
 * Mood as musical attributes with a human display label.
 *
 * AI systems should treat {@link attributes} as the primary representation;
 * {@link name} is display / retrieval only—never the ID.
 *
 * Harmony associations (scales, chord types) are graph edges
 * (`mood_associated_with_harmony`)—not fields on this entity.
 *
 * Canonical ID example: `mood.tense`.
 */
export interface MoodDefinition {
  id: MoodId;
  /** Display label, e.g. "tense", "chill", "epic". */
  name: string;
  attributes: MoodAttributeVector;
  description?: string;
}
