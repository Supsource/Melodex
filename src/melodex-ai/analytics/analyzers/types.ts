import type {
  AnalyticsContext,
  DatasetAnalyticsContext,
} from '../context/types';
import type {
  AnalyticsPresentation,
  CorpusAnalyticsReport,
  DatasetAnalyticsReport,
} from '../reports/types';
import type { CustomAnalyticsRegistry } from '../registry/types';

/**
 * Analyzes a single valid CorpusDocument into metrics + quality findings.
 * Does not validate or normalize.
 */
export interface CorpusAnalyzer {
  analyze(context: AnalyticsContext): CorpusAnalyticsReport;
  /** Machine report + human-readable summary. */
  present(context: AnalyticsContext): AnalyticsPresentation<CorpusAnalyticsReport>;
}

/**
 * Aggregates analytics across many CorpusDocuments.
 */
export interface DatasetAnalyzer {
  analyze(context: DatasetAnalyticsContext): DatasetAnalyticsReport;
  present(context: DatasetAnalyticsContext): AnalyticsPresentation<DatasetAnalyticsReport>;
}

/**
 * Bound analytics host: corpus + dataset analyzers and custom metric registry.
 */
export interface AnalyticsRuntime {
  readonly corpus: CorpusAnalyzer;
  readonly dataset: DatasetAnalyzer;
  readonly custom: CustomAnalyticsRegistry;
}
