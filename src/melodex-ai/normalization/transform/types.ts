/**
 * A single recorded change produced by a normalization rule.
 *
 * Supports reproducibility and debugging. `before` / `after` are JSON-pointer
 * scoped snapshots or scalar values—not full document dumps.
 */
export interface NormalizationTransform {
  /** Rule that applied the change. */
  ruleId: string;
  /** JSON Pointer–style path within the document (e.g. `/tracks/0/order`). */
  path: string;
  /** Value before the transform (JSON-serializable). */
  before: unknown;
  /** Value after the transform (JSON-serializable). */
  after: unknown;
  /** Why the rule changed this field (human + machine readable). */
  reason: string;
}

/**
 * Ordered log of all transforms applied during one normalization pass.
 * Empty when the document was already canonical under the active profile
 * (idempotent no-op).
 */
export interface NormalizationTransformLog {
  /** Profile used for this pass. */
  profileId: string;
  /** Transforms in application order. */
  transforms: readonly NormalizationTransform[];
}
