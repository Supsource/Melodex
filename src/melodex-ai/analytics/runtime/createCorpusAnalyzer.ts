import { ANALYTICS_SCHEMA_VERSION } from '../schema/version';
import type { AnalyticsContext, AnalyticsOptions } from '../context/types';
import type { CorpusAnalyzer } from '../analyzers/types';
import type {
  AnalyticsPresentation,
  CorpusAnalyticsReport,
} from '../reports/types';
import type {
  CustomAnalyticsRegistry,
  CustomMetricContribution,
} from '../registry/types';
import { formatCorpusReport } from '../summary/format';
import { computeCorpusMetrics } from './corpusMetrics';
import { analyzeQuality, qualityReportFromFindings } from './quality';

export interface CreateCorpusAnalyzerOptions {
  custom?: CustomAnalyticsRegistry;
  defaultOptions?: AnalyticsOptions;
}

function runCustom(
  context: AnalyticsContext,
  registry: CustomAnalyticsRegistry | undefined
): CustomMetricContribution[] {
  if (!registry) return [];
  return registry.list().map((mod) => mod.analyzeCorpus(context));
}

export function createCorpusAnalyzer(
  options: CreateCorpusAnalyzerOptions = {}
): CorpusAnalyzer {
  const { custom, defaultOptions } = options;

  const analyze = (context: AnalyticsContext): CorpusAnalyticsReport => {
    const mergedOptions: AnalyticsOptions = {
      ...defaultOptions,
      ...context.options,
    };
    const ctx: AnalyticsContext = {
      document: context.document,
      ...(context.knowledge ? { knowledge: context.knowledge } : {}),
      options: mergedOptions,
    };

    const metrics = computeCorpusMetrics(ctx.document);
    const baseQuality = analyzeQuality(ctx.document, mergedOptions);
    const customContributions = runCustom(ctx, custom);
    const extraFindings = customContributions.flatMap((c) => c.findings ?? []);
    const quality =
      extraFindings.length === 0
        ? baseQuality
        : qualityReportFromFindings([...baseQuality.findings, ...extraFindings]);

    return {
      schemaVersion: ANALYTICS_SCHEMA_VERSION,
      kind: 'corpus',
      documentId: ctx.document.id,
      metrics,
      quality,
      custom: customContributions,
    };
  };

  return {
    analyze,
    present(context): AnalyticsPresentation<CorpusAnalyticsReport> {
      const report = analyze(context);
      return { report, summary: formatCorpusReport(report) };
    },
  };
}
