import type { ValidationError } from '../../validation/error/types';
import type { CorpusDocument } from '../../corpus/document/types';
import type { NormalizationTransformLog } from '../transform/types';

/**
 * Outcome of normalizing a valid {@link CorpusDocument}.
 *
 * Normalization assumes the input already passed Validation (or documents
 * why warnings were emitted). It must not invent musical content.
 */
export interface NormalizationResult {
  /** Canonical document after all enabled rules. */
  normalized: CorpusDocument;
  /** Ordered log of applied transforms (empty if already canonical). */
  appliedTransforms: NormalizationTransformLog;
  /**
   * Non-fatal issues (e.g. skipped default because knowledge id missing).
   * Reuses validation error shape for tooling uniformity; severity should be `warning`.
   */
  warnings: readonly ValidationError[];
  /**
   * When true, a second normalize pass with the same profile must yield
   * zero additional transforms (idempotency certificate from the runtime).
   * Architecture requires runtimes to uphold this; the flag documents the claim.
   */
  idempotent?: boolean;
}
