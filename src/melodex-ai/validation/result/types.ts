import type { ValidationError } from '../error/types';

/**
 * Aggregate outcome of running a validator / pipeline on a corpus document.
 *
 * `valid` is `true` iff {@link errors} is empty. Warnings never flip `valid`.
 */
export interface ValidationResult {
  /** `true` when there are no severity=`error` findings. */
  valid: boolean;
  /** Fatal findings that block tokenizers, trainers, inference, and editors. */
  errors: readonly ValidationError[];
  /** Non-fatal findings; consumers may log or surface in UI. */
  warnings: readonly ValidationError[];
}

/**
 * Empty successful result shape (documentation / test fixture contract).
 * Runtime helpers may construct this later—not part of this architecture package's duties.
 */
export type EmptyValidationResult = ValidationResult & {
  valid: true;
  errors: readonly [];
};
