/**
 * Machine-readable quality finding codes.
 * Custom modules should use `CUSTOM.<MODULE>_<NAME>`.
 */
export type QualityFindingCode =
  | 'MISSING_METADATA'
  | 'DUPLICATE_ID'
  | 'SPARSE_TIMELINE'
  | 'EMPTY_CLIP'
  | 'INVALID_DISTRIBUTION'
  | 'UNUSUAL_NOTE_RANGE'
  | `CUSTOM.${string}`;

export type QualityFindingSeverity = 'info' | 'warning' | 'error';

/**
 * A quality observation—analytics only.
 * Does not replace Validation Layer errors.
 */
export interface QualityFinding {
  readonly code: QualityFindingCode;
  readonly severity: QualityFindingSeverity;
  /** JSON Pointer–style path into the corpus document. */
  readonly path: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface QualityReportSummary {
  readonly missingMetadataCount: number;
  readonly duplicateIdCount: number;
  readonly sparseTimelineCount: number;
  readonly emptyClipCount: number;
  readonly invalidDistributionCount: number;
  readonly unusualNoteRangeCount: number;
  readonly customCount: number;
  readonly total: number;
}

/**
 * Quality metrics for one document (or aggregated counts at dataset level).
 */
export interface QualityReport {
  readonly findings: readonly QualityFinding[];
  readonly summary: QualityReportSummary;
}
