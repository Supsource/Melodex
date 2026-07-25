import type { CorpusDocument } from '../../corpus/document/types';
import type { AnalyticsContext, DatasetAnalyticsContext } from '../context/types';
import type { QualityFinding } from '../findings/types';
import type { MetricValue } from '../metrics/types';

/**
 * Result of a custom analytics module over one document or an aggregate.
 */
export interface CustomMetricContribution {
  readonly moduleId: string;
  readonly values: Readonly<Record<string, MetricValue>>;
  readonly findings?: readonly QualityFinding[];
}

/**
 * Extensible analytics module—future packages register without editing core.
 */
export interface CustomMetricModule {
  /** Stable id, prefer `custom.<package>.<name>`. */
  readonly id: string;
  readonly description: string;
  /** Analyze a single corpus document. */
  analyzeCorpus(context: AnalyticsContext): CustomMetricContribution;
  /**
   * Optional dataset aggregation over per-document contributions from this module.
   * When omitted, dataset reports list concatenated contributions.
   */
  aggregate?(
    contributions: readonly CustomMetricContribution[],
    context: DatasetAnalyticsContext
  ): CustomMetricContribution;
}

/**
 * Registry for custom analytics modules.
 */
export interface CustomAnalyticsRegistry {
  register(module: CustomMetricModule): void;
  unregister(moduleId: string): void;
  list(): readonly CustomMetricModule[];
  has(moduleId: string): boolean;
  get(moduleId: string): CustomMetricModule | undefined;
}

export const CUSTOM_METRIC_MODULE_ID_PREFIX = 'custom.' as const;

/** @deprecated Prefer CustomMetricModule — alias for docs. */
export type CustomAnalyticsModule = CustomMetricModule;

export type { CorpusDocument };
