import type { ValidationResult } from '../../validation/result/types';
import type { NormalizationResult } from '../../normalization/result/types';
import type { CorpusAnalyticsReport } from '../../analytics/reports/types';

/**
 * Precomputed or live diagnostics for explorer display.
 * Explorer does not own validation/normalization/analytics—it only surfaces them.
 */
export interface ExplorerDiagnosticsInput {
  readonly validation?: ValidationResult;
  readonly normalization?: Pick<
    NormalizationResult,
    'appliedTransforms' | 'warnings' | 'idempotent'
  >;
  readonly analytics?: CorpusAnalyticsReport;
}

export interface ValidationDiagnosticsSummary {
  readonly present: boolean;
  readonly valid?: boolean;
  readonly errorCount: number;
  readonly warningCount: number;
  readonly codes: readonly string[];
}

export interface NormalizationDiagnosticsSummary {
  readonly present: boolean;
  readonly transformCount: number;
  readonly warningCount: number;
  readonly idempotent?: boolean;
  readonly ruleIds: readonly string[];
}

export interface AnalyticsDiagnosticsSummary {
  readonly present: boolean;
  readonly noteCount?: number;
  readonly trackCount?: number;
  readonly clipCount?: number;
  readonly durationTicks?: number;
  readonly qualityFindingCount?: number;
}

export interface DiagnosticsSummary {
  readonly validation: ValidationDiagnosticsSummary;
  readonly normalization: NormalizationDiagnosticsSummary;
  readonly analytics: AnalyticsDiagnosticsSummary;
}
