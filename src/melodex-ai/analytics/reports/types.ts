import type { CorpusDocumentId } from '../../corpus/primitives/ids';
import type { AnalyticsSchemaVersion } from '../schema/version';
import type {
  CountDistribution,
  TempoSummary,
} from '../metrics/types';
import type { QualityReport } from '../findings/types';
import type { CustomMetricContribution } from '../registry/types';

/**
 * Structured corpus metrics for a single {@link CorpusDocument}.
 */
export interface CorpusMetrics {
  readonly noteCount: number;
  readonly trackCount: number;
  readonly clipCount: number;
  /** Estimated document length in ticks (see runtime duration policy). */
  readonly durationTicks: number;
  readonly tempo: TempoSummary;
  readonly pitchDistribution: CountDistribution;
  readonly velocityDistribution: CountDistribution;
  readonly instrumentUsage: CountDistribution;
  readonly roleUsage: CountDistribution;
  readonly sectionUsage: CountDistribution;
}

/**
 * Machine-readable analytics report for one corpus document.
 * Deterministic for a given document + options (no wall-clock timestamps).
 */
export interface CorpusAnalyticsReport {
  readonly schemaVersion: AnalyticsSchemaVersion;
  readonly kind: 'corpus';
  readonly documentId: CorpusDocumentId;
  readonly metrics: CorpusMetrics;
  readonly quality: QualityReport;
  /** Contributions from registered custom metric modules. */
  readonly custom: readonly CustomMetricContribution[];
}

export interface DatasetAverages {
  readonly tracks: number;
  readonly notes: number;
  readonly clips: number;
  readonly durationTicks: number;
}

export interface DatasetTotals {
  readonly tracks: number;
  readonly notes: number;
  readonly clips: number;
  readonly durationTicks: number;
}

/**
 * Aggregated metrics across many corpus documents.
 */
export interface DatasetMetrics {
  readonly documentCount: number;
  readonly averages: DatasetAverages;
  readonly totals: DatasetTotals;
  readonly genreDistribution: CountDistribution;
  readonly moodDistribution: CountDistribution;
  /** Documents that use each instrument at least once. */
  readonly instrumentCoverage: CountDistribution;
  /** Documents that use each chord id at least once. */
  readonly chordCoverage: CountDistribution;
  /** Documents that use each arrangement section kind at least once. */
  readonly sectionCoverage: CountDistribution;
}

/**
 * Machine-readable analytics report for a dataset / corpus batch.
 */
export interface DatasetAnalyticsReport {
  readonly schemaVersion: AnalyticsSchemaVersion;
  readonly kind: 'dataset';
  readonly metrics: DatasetMetrics;
  readonly quality: QualityReport;
  readonly custom: readonly CustomMetricContribution[];
  /** Optional per-document corpus reports when requested. */
  readonly documents?: readonly CorpusAnalyticsReport[];
}

export type AnalyticsReport = CorpusAnalyticsReport | DatasetAnalyticsReport;

/**
 * Dual presentation: structured report + human-readable summary text.
 */
export interface AnalyticsPresentation<T extends AnalyticsReport = AnalyticsReport> {
  readonly report: T;
  readonly summary: string;
}
