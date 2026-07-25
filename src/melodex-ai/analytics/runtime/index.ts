/**
 * Melodex AI Analytics Runtime
 *
 * Executable corpus / dataset analyzers + quality metrics.
 */

export { createAnalyticsRuntime } from './createAnalyticsRuntime';
export type { CreateAnalyticsRuntimeOptions } from './createAnalyticsRuntime';
export { createCorpusAnalyzer } from './createCorpusAnalyzer';
export type { CreateCorpusAnalyzerOptions } from './createCorpusAnalyzer';
export { createDatasetAnalyzer } from './createDatasetAnalyzer';
export type { CreateDatasetAnalyzerOptions } from './createDatasetAnalyzer';
export { InMemoryAnalyticsRegistry } from './InMemoryAnalyticsRegistry';
export { computeCorpusMetrics } from './corpusMetrics';
export { analyzeQuality, aggregateQualityReports, qualityReportFromFindings } from './quality';
export {
  collectNotes,
  estimateDurationTicks,
  clipCoverageRatio,
} from './collect';
export {
  buildCountDistribution,
  summarizeNumbers,
  safeMean,
  emptyDistribution,
} from './helpers';
