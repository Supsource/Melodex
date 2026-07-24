import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { CorpusDocument } from '../../corpus/document/types';
import type { ValidationResult } from '../../validation/result/types';
import type { NormalizationResult } from '../../normalization/result/types';
import type { NormalizationProfileIdValue } from '../../normalization/profile/types';
import { createCorpusValidator } from '../../validation';
import { createCorpusNormalizer } from '../../normalization';
import {
  createAnalyticsRuntime,
  type CorpusAnalyticsReport,
  type DatasetAnalyticsReport,
} from '../../analytics';
import type {
  DatasetImportReport,
  DatasetImportSkip,
  DatasetImportValidationFailure,
  DatasetNormalizationSummary,
  DatasetId,
} from '../../datasets';

export interface ParsedImportCandidate {
  sourceItemId: string;
  path?: string;
  document: CorpusDocument;
}

export interface RunImportPipelineOptions {
  datasetId: DatasetId;
  datasetVersion: string;
  knowledge: KnowledgeRegistry;
  candidates: readonly ParsedImportCandidate[];
  skipped: readonly DatasetImportSkip[];
  normalizationProfile: NormalizationProfileIdValue;
  runNormalization?: boolean;
  runAnalytics?: boolean;
  warnings?: readonly string[];
  startedAtMs: number;
}

/**
 * Shared validate → normalize → analyze pipeline for reference importers.
 * Continues past validation failures; never throws for rule findings.
 */
export function runImportPipeline(
  options: RunImportPipelineOptions
): DatasetImportReport {
  const validator = createCorpusValidator({ knowledge: options.knowledge });
  const normalizer = createCorpusNormalizer({
    knowledge: options.knowledge,
    profileId: options.normalizationProfile,
  });
  const analytics =
    options.runAnalytics === false ? null : createAnalyticsRuntime();

  const imported: CorpusDocument[] = [];
  const validationResults: ValidationResult[] = [];
  const validationFailures: DatasetImportValidationFailure[] = [];
  const normalizationResults: NormalizationResult[] = [];
  const normalizationSummaries: DatasetNormalizationSummary[] = [];
  const documentAnalytics: CorpusAnalyticsReport[] = [];
  const warnings = [...(options.warnings ?? [])];

  for (const candidate of options.candidates) {
    const validation = validator.validate({
      document: candidate.document,
      knowledge: options.knowledge,
    });
    validationResults.push(validation);

    if (!validation.valid) {
      validationFailures.push({
        sourceItemId: candidate.sourceItemId,
        ...(candidate.path ? { path: candidate.path } : {}),
        result: validation,
      });
      continue;
    }

    let document = candidate.document;
    if (options.runNormalization !== false) {
      const norm = normalizer.normalize({
        document,
        knowledge: options.knowledge,
        profileId: options.normalizationProfile,
      });
      normalizationResults.push(norm);
      document = norm.normalized;
      normalizationSummaries.push({
        documentId: document.id,
        sourceItemId: candidate.sourceItemId,
        transformCount: norm.appliedTransforms.transforms.length,
        warningCount: norm.warnings.length,
        ...(norm.idempotent !== undefined ? { idempotent: norm.idempotent } : {}),
      });
    }

    imported.push(document);

    if (analytics) {
      documentAnalytics.push(
        analytics.corpus.analyze({
          document,
          knowledge: options.knowledge,
        })
      );
    }
  }

  let analyticsSummary: DatasetAnalyticsReport | undefined;
  if (analytics && imported.length > 0) {
    analyticsSummary = analytics.dataset.analyze({
      documents: imported,
      knowledge: options.knowledge,
    });
  }

  return {
    datasetId: options.datasetId,
    datasetVersion: options.datasetVersion,
    documents: imported,
    imported,
    skipped: options.skipped,
    validationFailures,
    validation: validationResults,
    normalization: normalizationResults,
    normalizationSummaries,
    ...(analyticsSummary ? { analyticsSummary } : {}),
    ...(documentAnalytics.length > 0 ? { documentAnalytics } : {}),
    elapsedMs: Math.max(0, Date.now() - options.startedAtMs),
    warnings,
  };
}
