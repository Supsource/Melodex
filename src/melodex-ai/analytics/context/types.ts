import type { CorpusDocument } from '../../corpus/document/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { CountDistribution, NumericSummary, TempoSummary } from '../metrics/types';
import type { QualityFinding } from '../findings/types';

/**
 * Options controlling analytics measurement (never mutates the document).
 */
export interface AnalyticsOptions {
  /**
   * MIDI pitch inclusive range considered "usual" for performance instruments.
   * Defaults to piano-ish `[21, 108]` (A0–C8). Outside → UNUSUAL_NOTE_RANGE.
   */
  usualPitchMin?: number;
  usualPitchMax?: number;
  /**
   * When true, include per-document corpus reports inside dataset reports.
   * Default false.
   */
  includeDocumentReports?: boolean;
  /**
   * When true, emit EMPTY_CLIP findings for empty / note-less clips.
   * Default true.
   */
  reportEmptyClips?: boolean;
  /**
   * Fraction of declared lengthTicks with no overlapping clips below which
   * the timeline is considered sparse. Default `0.75` (coverage < 25%).
   */
  sparseCoverageThreshold?: number;
}

/**
 * Read-only analysis context.
 */
export interface AnalyticsContext {
  readonly document: CorpusDocument;
  /** Optional knowledge for display labels only—never required for core metrics. */
  readonly knowledge?: KnowledgeRegistry;
  readonly options?: AnalyticsOptions;
}

export interface DatasetAnalyticsContext {
  readonly documents: readonly CorpusDocument[];
  readonly knowledge?: KnowledgeRegistry;
  readonly options?: AnalyticsOptions;
}

/** Internal builder helpers shared with custom modules (optional). */
export type DistributionBuilder = {
  increment(key: string, by?: number): void;
  build(): CountDistribution;
};

export type {
  CountDistribution,
  NumericSummary,
  TempoSummary,
  QualityFinding,
};
