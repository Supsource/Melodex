/**
 * Idempotency contracts for normalization runtimes.
 *
 * Architectural guarantee (not enforced in this package):
 * For the same profile, defaults, and knowledge snapshot,
 * `normalize(normalize(doc)).appliedTransforms.transforms` is empty.
 */
export interface IdempotentNormalizationContract {
  /**
   * Runtime claim: a second pass yields no transforms.
   * Implementers should assert this in tests.
   */
  readonly guaranteesIdempotency: true;
}

/**
 * Content-invention prohibition—documentation as a type-level marker.
 * Rules that would add notes, clips, harmony, or automation violate the layer.
 */
export type NormalizationContentPolicy = {
  readonly mayInventNotes: false;
  readonly mayInventClips: false;
  readonly mayInventHarmony: false;
  readonly mayInventAutomation: false;
  /** Documented metadata / tempo / ordering defaults only. */
  readonly mayApplyDocumentedDefaults: true;
};

export const NORMALIZATION_CONTENT_POLICY: NormalizationContentPolicy = {
  mayInventNotes: false,
  mayInventClips: false,
  mayInventHarmony: false,
  mayInventAutomation: false,
  mayApplyDocumentedDefaults: true,
};
