import type { ValidationErrorCodeValue } from './codes';

/**
 * Issue severity. `error` fails validation; `warning` does not.
 */
export type ValidationSeverity = 'error' | 'warning';

/**
 * Single validation finding against a {@link import('../../corpus/document/types').CorpusDocument}.
 *
 * `path` uses JSON Pointer–style segments (e.g. `/clips/3/content/notes/0/startTick`).
 */
export interface ValidationError {
  /** Stable machine-readable code. */
  code: ValidationErrorCodeValue;
  severity: ValidationSeverity;
  /** Location within the corpus document. */
  path: string;
  /** Human-readable explanation. */
  message: string;
  /** Actionable hint for authors / repair tools. */
  suggestion?: string;
  /** Optional rule id that produced this finding. */
  ruleId?: string;
}

/** Alias emphasizing non-fatal findings; same shape as {@link ValidationError}. */
export type ValidationWarning = ValidationError & { severity: 'warning' };
