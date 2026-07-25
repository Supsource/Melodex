import type { CorpusDocument } from '../../corpus/document/types';
import type { DatasetImportReport } from '../../datasets';
import {
  createKnowledgeRuntime,
  type KnowledgeRegistry,
} from '../../knowledge';
import {
  createDatasetBuilder,
  type DatasetSplitName,
  type TrainingDatasetBuild,
} from '../../dataset-builder';
import { createMaestroImporter } from '../../importers/maestro';
import { createPop909Importer } from '../../importers/pop909';
import { createSlakh2100Importer } from '../../importers/slakh2100';
import type {
  CreateUnifiedCorpusBuilderOptions,
  UnifiedCorpusBuilder,
} from '../api/types';
import { UNIFIED_CORPUS_SCHEMA_VERSION } from '../schema/version';
import type {
  UnifiedCorpusBuild,
  UnifiedSourceImportSummary,
} from '../types/report';
import {
  inferDocumentSplit,
  stampUnifiedProvenance,
} from './provenance';
import { buildUnifiedCorpusReport } from './report';
import { canonicalStringify } from './serialize';

/**
 * Create the Unified Music Corpus Builder.
 *
 * Merges MAESTRO + POP909 + Slakh2100 imports into one canonical corpus
 * (single source of truth for future training). Does not train.
 */
export function createUnifiedCorpusBuilder(
  options: CreateUnifiedCorpusBuilderOptions
): UnifiedCorpusBuilder {
  if (!options.corpusId?.trim()) {
    throw new Error('corpusId is required');
  }
  if (!options.createdAt?.trim()) {
    throw new Error(
      'createdAt is required (use a fixed ISO timestamp for reproducibility)'
    );
  }

  const knowledge: KnowledgeRegistry =
    options.knowledge ?? createKnowledgeRuntime();

  return {
    async build(): Promise<UnifiedCorpusBuild> {
      const perSourceReports: Record<string, DatasetImportReport> = {};
      const sourceSummaries: UnifiedSourceImportSummary[] = [];
      const collected: CorpusDocument[] = [];

      const sources = options.sources;

      if (sources.maestro) {
        const report = await createMaestroImporter({
          rootDir: sources.maestro.rootDir,
          knowledge,
        }).import({
          ...(sources.maestro.importOptions ?? {}),
          runNormalization:
            sources.maestro.importOptions?.runNormalization !== false,
          runAnalytics:
            options.runSourceAnalytics !== false &&
            sources.maestro.importOptions?.runAnalytics !== false,
        });
        perSourceReports['dataset.maestro'] = report;
        sourceSummaries.push(summaryFrom(report));
        collected.push(...report.imported);
      }

      if (sources.pop909) {
        const report = await createPop909Importer({
          rootDir: sources.pop909.rootDir,
          knowledge,
        }).import({
          ...(sources.pop909.importOptions ?? {}),
          runNormalization:
            sources.pop909.importOptions?.runNormalization !== false,
          runAnalytics:
            options.runSourceAnalytics !== false &&
            sources.pop909.importOptions?.runAnalytics !== false,
        });
        perSourceReports['dataset.pop909'] = report;
        sourceSummaries.push(summaryFrom(report));
        collected.push(...report.imported);
      }

      if (sources.slakh2100) {
        const report = await createSlakh2100Importer({
          rootDir: sources.slakh2100.rootDir,
          knowledge,
        }).import({
          ...(sources.slakh2100.importOptions ?? {}),
          runNormalization:
            sources.slakh2100.importOptions?.runNormalization !== false,
          runAnalytics:
            options.runSourceAnalytics !== false &&
            sources.slakh2100.importOptions?.runAnalytics !== false,
        });
        perSourceReports['dataset.slakh2100'] = report;
        sourceSummaries.push(summaryFrom(report));
        collected.push(...report.imported);
      }

      // Deterministic merge order by document id
      const stamped = collected
        .map((doc) =>
          stampUnifiedProvenance(doc, {
            corpusId: options.corpusId,
            createdAt: options.createdAt,
          })
        )
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));

      // Deduplicate by document id (keep first = stable after sort)
      const seen = new Set<string>();
      const documents: CorpusDocument[] = [];
      for (const doc of stamped) {
        const id = String(doc.id);
        if (seen.has(id)) continue;
        seen.add(id);
        documents.push(doc);
      }

      const report = buildUnifiedCorpusReport({
        corpusId: options.corpusId,
        createdAt: options.createdAt,
        documents,
        knowledge,
      });

      const defaults = options.datasetBuilderDefaults ?? {};

      const build: UnifiedCorpusBuild = {
        corpusId: options.corpusId,
        createdAt: options.createdAt,
        schemaVersion: UNIFIED_CORPUS_SCHEMA_VERSION,
        documents,
        report,
        sourceSummaries,
        perSourceReports,
        toDatasetBuild(override = {}) {
          const packing = normalizePacking(
            override.packing ?? defaults.packing,
          );
          return feedDatasetBuilder(documents, {
            corpusId: options.corpusId,
            createdAt: options.createdAt,
            ...(packing ? { packing } : {}),
            ...(typeof (override.shardSizeSequences ?? defaults.shardSizeSequences) ===
            'number'
              ? {
                  shardSizeSequences:
                    override.shardSizeSequences ?? defaults.shardSizeSequences,
                }
              : {}),
            splitMode: override.split ?? inferSplitMode(defaults.split),
          });
        },
        serializeReport() {
          return canonicalStringify(report) + '\n';
        },
      };

      return build;
    },
  };
}

function summaryFrom(report: DatasetImportReport): UnifiedSourceImportSummary {
  return {
    datasetId: String(report.datasetId),
    imported: report.imported.length,
    skipped: report.skipped.length,
    validationFailures: report.validationFailures.length,
    elapsedMs: report.elapsedMs,
  };
}

function normalizePacking(
  packing: { mode?: string; contextLength?: number } | undefined,
): { mode?: 'document' | 'fixed'; contextLength?: number } | undefined {
  if (!packing) return undefined;
  const mode =
    packing.mode === 'document' || packing.mode === 'fixed'
      ? packing.mode
      : undefined;
  const contextLength =
    typeof packing.contextLength === 'number' ? packing.contextLength : undefined;
  if (mode === undefined && contextLength === undefined) return undefined;
  return {
    ...(mode !== undefined ? { mode } : {}),
    ...(contextLength !== undefined ? { contextLength } : {}),
  };
}

function inferSplitMode(
  split: { mode?: string } | undefined
): 'metadata' | 'ratios' | 'explicit' {
  const mode = split?.mode;
  if (mode === 'ratios' || mode === 'explicit' || mode === 'metadata') {
    return mode;
  }
  return 'explicit';
}

function feedDatasetBuilder(
  documents: readonly CorpusDocument[],
  options: {
    corpusId: string;
    createdAt: string;
    packing?: { mode?: 'document' | 'fixed'; contextLength?: number };
    shardSizeSequences?: number;
    splitMode: 'metadata' | 'ratios' | 'explicit';
  }
): TrainingDatasetBuild {
  const sourceDatasets = [
    ...new Set(documents.map((d) => d.provenance.source)),
  ].sort();

  const builder = createDatasetBuilder({
    datasetId: options.corpusId,
    createdAt: options.createdAt,
    sourceDatasets,
    packing: {
      mode: options.packing?.mode ?? 'document',
      contextLength: options.packing?.contextLength ?? 512,
    },
    shardSizeSequences: options.shardSizeSequences ?? 64,
    split:
      options.splitMode === 'ratios'
        ? { mode: 'ratios' }
        : options.splitMode === 'metadata'
          ? { mode: 'metadata' }
          : { mode: 'explicit', defaultSplit: 'train' },
  });

  for (const doc of documents) {
    const split: DatasetSplitName | undefined = inferDocumentSplit(doc);
    builder.add(doc, {
      sourceDataset: doc.provenance.source,
      ...(split ? { split } : { split: 'train' as DatasetSplitName }),
    });
  }

  return builder.build();
}
