import type { CorpusDocument } from '../../corpus/document/types';
import type { DatasetImportReport } from '../../datasets';
import type {
  CountDistribution,
  NumericSummary,
} from '../../analytics/metrics/types';
import type { DatasetAnalyticsReport } from '../../analytics/reports/types';
import type { TrainingDatasetBuild } from '../../dataset-builder';
import type { UnifiedCorpusSchemaVersion } from '../schema/version';

/** Supported source datasets for the unified music corpus. */
export type UnifiedSourceId =
  | 'dataset.maestro'
  | 'dataset.pop909'
  | 'dataset.slakh2100';

/**
 * Per-document provenance snapshot for unified reports / filtering.
 */
export interface UnifiedDocumentProvenance {
  readonly documentId: string;
  readonly dataset: UnifiedSourceId | string;
  readonly source: string;
  readonly sourceItemId?: string;
  readonly license?: string;
  readonly composer?: string;
  readonly split?: string;
}

/**
 * Unified dataset report — single source of truth metrics for training.
 */
export interface UnifiedCorpusReport {
  readonly schemaVersion: UnifiedCorpusSchemaVersion;
  readonly kind: 'unified_corpus';
  readonly corpusId: string;
  readonly createdAt: string;
  readonly documentCount: number;
  /** Documents per source dataset. */
  readonly datasetDistribution: CountDistribution;
  readonly instruments: CountDistribution;
  readonly tempos: NumericSummary;
  readonly keys: CountDistribution;
  readonly timeSignatures: CountDistribution;
  readonly noteCounts: NumericSummary;
  readonly averageProjectLengthTicks: number;
  readonly averageTracks: number;
  readonly totals: {
    readonly notes: number;
    readonly tracks: number;
    readonly clips: number;
    readonly durationTicks: number;
  };
  /** Core Melodex dataset analytics (instruments, genres, quality, …). */
  readonly datasetAnalytics: DatasetAnalyticsReport;
  /** Compact provenance index (deterministic order). */
  readonly provenanceIndex: readonly UnifiedDocumentProvenance[];
}

export interface UnifiedSourceImportSummary {
  readonly datasetId: string;
  readonly imported: number;
  readonly skipped: number;
  readonly validationFailures: number;
  readonly elapsedMs: number;
}

/**
 * Result of building the unified music corpus.
 */
export interface UnifiedCorpusBuild {
  readonly corpusId: string;
  readonly createdAt: string;
  readonly schemaVersion: UnifiedCorpusSchemaVersion;
  /** All validated+normalized CorpusDocuments (deterministic id order). */
  readonly documents: readonly CorpusDocument[];
  readonly report: UnifiedCorpusReport;
  readonly sourceSummaries: readonly UnifiedSourceImportSummary[];
  readonly perSourceReports: Readonly<Record<string, DatasetImportReport>>;
  /** Feed documents into Dataset Builder and return training shards. */
  toDatasetBuild(options?: {
    packing?: { mode?: 'document' | 'fixed'; contextLength?: number };
    shardSizeSequences?: number;
    split?: 'metadata' | 'ratios' | 'explicit';
  }): TrainingDatasetBuild;
  /** Canonical JSON of the unified report (byte-stable). */
  serializeReport(): string;
}
