import type { AnalyticsOptions } from '../context/types';
import type { AnalyticsRuntime } from '../analyzers/types';
import type { CustomMetricModule } from '../registry/types';
import { createCorpusAnalyzer } from './createCorpusAnalyzer';
import { createDatasetAnalyzer } from './createDatasetAnalyzer';
import { InMemoryAnalyticsRegistry } from './InMemoryAnalyticsRegistry';

export interface CreateAnalyticsRuntimeOptions {
  defaultOptions?: AnalyticsOptions;
  /** Seed custom metric modules. */
  modules?: readonly CustomMetricModule[];
}

/**
 * Construct a bound analytics runtime (corpus + dataset + custom registry).
 */
export function createAnalyticsRuntime(
  options: CreateAnalyticsRuntimeOptions = {}
): AnalyticsRuntime {
  const custom = new InMemoryAnalyticsRegistry();
  for (const mod of options.modules ?? []) {
    custom.register(mod);
  }

  const bound = {
    custom,
    ...(options.defaultOptions ? { defaultOptions: options.defaultOptions } : {}),
  };
  return {
    corpus: createCorpusAnalyzer(bound),
    dataset: createDatasetAnalyzer(bound),
    custom,
  };
}
