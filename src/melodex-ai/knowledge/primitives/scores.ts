import type { NormalizedAttribute } from './ranges';

/**
 * Weighted suitability / commonality score for knowledge-graph edges.
 *
 * Models should treat {@link AffinityScore.value} as the primary signal and
 * {@link AffinityScore.confidence} as optional epistemic weight (e.g. sparse data).
 */
export interface AffinityScore {
  /** Strength of the relationship in `[0, 1]`. */
  value: NormalizedAttribute;
  /** Optional confidence that `value` is well-supported, in `[0, 1]`. */
  confidence?: NormalizedAttribute;
}

/**
 * Alias for edge weight fields that express "how suitable / how common".
 * Prefer {@link AffinityScore} when confidence is meaningful.
 */
export type SuitabilityWeight = NormalizedAttribute;
