import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { CorpusDocument } from '../../corpus/document/types';
import { createCorpusValidator } from '../../validation';
import { createAnalyticsRuntime } from '../../analytics';
import type {
  DiagnosticsSummary,
  ExplorerDiagnosticsInput,
} from '../diagnostics/types';

export interface ResolveDiagnosticsOptions {
  document: CorpusDocument;
  knowledge?: KnowledgeRegistry;
  input?: ExplorerDiagnosticsInput;
  liveValidation?: boolean;
  liveAnalytics?: boolean;
}

export function summarizeDiagnostics(
  input: ExplorerDiagnosticsInput = {}
): DiagnosticsSummary {
  const validation = input.validation;
  const normalization = input.normalization;
  const analytics = input.analytics;

  const codes = validation
    ? [
        ...new Set([
          ...validation.errors.map((e) => e.code),
          ...validation.warnings.map((e) => e.code),
        ]),
      ].sort()
    : [];

  const ruleIds = normalization
    ? [
        ...new Set(
          normalization.appliedTransforms.transforms.map((t) => t.ruleId)
        ),
      ].sort()
    : [];

  return {
    validation: {
      present: validation !== undefined,
      ...(validation ? { valid: validation.valid } : {}),
      errorCount: validation?.errors.length ?? 0,
      warningCount: validation?.warnings.length ?? 0,
      codes,
    },
    normalization: {
      present: normalization !== undefined,
      transformCount: normalization?.appliedTransforms.transforms.length ?? 0,
      warningCount: normalization?.warnings.length ?? 0,
      ...(normalization?.idempotent !== undefined
        ? { idempotent: normalization.idempotent }
        : {}),
      ruleIds,
    },
    analytics: {
      present: analytics !== undefined,
      ...(analytics
        ? {
            noteCount: analytics.metrics.noteCount,
            trackCount: analytics.metrics.trackCount,
            clipCount: analytics.metrics.clipCount,
            durationTicks: analytics.metrics.durationTicks,
            qualityFindingCount: analytics.quality.summary.total,
          }
        : {}),
    },
  };
}

/** Resolve diagnostics from input and optional live runtimes. */
export function resolveDiagnostics(
  options: ResolveDiagnosticsOptions
): DiagnosticsSummary {
  let validation = options.input?.validation;
  let normalization = options.input?.normalization;
  let analytics = options.input?.analytics;

  if (!validation && options.liveValidation && options.knowledge) {
    const validator = createCorpusValidator({ knowledge: options.knowledge });
    validation = validator.validate({
      document: options.document,
      knowledge: options.knowledge,
    });
  }

  if (!analytics && options.liveAnalytics && options.knowledge) {
    const runtime = createAnalyticsRuntime();
    analytics = runtime.corpus.analyze({
      document: options.document,
      knowledge: options.knowledge,
    });
  }

  return summarizeDiagnostics({
    ...(validation ? { validation } : {}),
    ...(normalization ? { normalization } : {}),
    ...(analytics ? { analytics } : {}),
  });
}
