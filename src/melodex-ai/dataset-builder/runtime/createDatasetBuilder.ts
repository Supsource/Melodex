import type { CorpusDocument } from '../../corpus/document/types';
import { CORPUS_SCHEMA_VERSION } from '../../corpus';
import { KNOWLEDGE_SCHEMA_VERSION } from '../../knowledge';
import { createCorpusTokenizer, TOKENIZER_SCHEMA_VERSION } from '../../tokenizer';
import type {
  AddDocumentOptions,
  CreateDatasetBuilderOptions,
  DatasetBuilder,
} from '../api/types';
import {
  DATASET_BUILDER_SCHEMA_VERSION,
  VOCABULARY_MANIFEST_VERSION,
} from '../schema/version';
import type {
  DatasetBuildStatistics,
  TrainingDatasetBuild,
  TrainingDatasetManifest,
} from '../types/manifest';
import type { PackedSequence, TokenShard } from '../types/shard';
import type { DatasetSplitName, SplitConfig } from '../types/splits';
import { DEFAULT_SPLIT_RATIOS } from '../types/splits';
import { DEFAULT_PACKING, type SequencePackingConfig } from '../types/packing';
import { DATASET_SPLIT_NAMES } from '../types/splits';
import { packDocumentStream } from './packing';
import { resolveDocumentSplit } from './split';
import { shardSequences } from './shard';
import { canonicalStringify } from './serialize';
import { buildVocabularyManifest } from './vocabularyManifest';

interface QueuedDocument {
  readonly document: CorpusDocument;
  readonly split?: DatasetSplitName;
  readonly sourceDataset?: string;
}

function mergePacking(
  partial?: Partial<SequencePackingConfig>
): SequencePackingConfig {
  return {
    ...DEFAULT_PACKING,
    ...partial,
  };
}

function mergeSplit(config?: SplitConfig): SplitConfig {
  if (!config) {
    return { mode: 'ratios', ratios: DEFAULT_SPLIT_RATIOS };
  }
  if (config.mode === 'ratios') {
    return {
      mode: 'ratios',
      ratios: config.ratios ?? DEFAULT_SPLIT_RATIOS,
      ...(config.defaultSplit ? { defaultSplit: config.defaultSplit } : {}),
    };
  }
  return {
    mode: config.mode,
    ...(config.ratios ? { ratios: config.ratios } : {}),
    ...(config.defaultSplit ? { defaultSplit: config.defaultSplit } : {}),
  };
}

function emptySplitCounts(): Record<DatasetSplitName, number> {
  return { train: 0, validation: 0, test: 0 };
}

function compareSequences(a: PackedSequence, b: PackedSequence): number {
  const d = a.documentId.localeCompare(b.documentId);
  if (d !== 0) return d;
  return a.windowIndex - b.windowIndex;
}

/**
 * Create a reproducible training dataset builder.
 */
export function createDatasetBuilder(
  options: CreateDatasetBuilderOptions
): DatasetBuilder {
  if (!options.datasetId || options.datasetId.trim().length === 0) {
    throw new Error('datasetId is required');
  }
  if (!options.createdAt || options.createdAt.trim().length === 0) {
    throw new Error(
      'createdAt is required (use a fixed ISO timestamp for reproducibility)'
    );
  }

  const tokenizer = options.tokenizer ?? createCorpusTokenizer();
  const packing = mergePacking(options.packing);
  const splitConfig = mergeSplit(options.split);
  const shardSizeSequences = options.shardSizeSequences ?? 64;
  const queue: QueuedDocument[] = [];
  const declaredSources = [...(options.sourceDatasets ?? [])];

  const builder: DatasetBuilder = {
    get size() {
      return queue.length;
    },

    add(document: CorpusDocument, addOptions: AddDocumentOptions = {}) {
      queue.push({
        document,
        ...(addOptions.split ? { split: addOptions.split } : {}),
        ...(addOptions.sourceDataset
          ? { sourceDataset: addOptions.sourceDataset }
          : {}),
      });
      return builder;
    },

    build(): TrainingDatasetBuild {
      // Deterministic document order
      const ordered = [...queue].sort((a, b) =>
        String(a.document.id).localeCompare(String(b.document.id))
      );

      const sequencesBySplit: Record<DatasetSplitName, PackedSequence[]> = {
        train: [],
        validation: [],
        test: [],
      };
      const documentsPerSplit = emptySplitCounts();
      const sourceSet = new Set<string>(declaredSources);

      let maxDocLen = 0;
      let minDocLen = Number.POSITIVE_INFINITY;
      let totalValid = 0;

      for (const item of ordered) {
        const documentId = String(item.document.id);
        if (item.sourceDataset) sourceSet.add(item.sourceDataset);
        const sourceFromProv = item.document.provenance.source;
        if (sourceFromProv) sourceSet.add(sourceFromProv);

        const split = resolveDocumentSplit(
          {
            documentId,
            ...(item.split ? { explicitSplit: item.split } : {}),
          },
          splitConfig
        );
        documentsPerSplit[split] += 1;

        const tok = tokenizer.tokenize(item.document);
        maxDocLen = Math.max(maxDocLen, tok.tokenCount);
        minDocLen = Math.min(minDocLen, tok.tokenCount);

        const packed = packDocumentStream(
          {
            documentId,
            typeIds: tok.typeIds,
            payloads: tok.payloads,
          },
          packing
        );
        for (const seq of packed) {
          totalValid += seq.validTokenCount;
          sequencesBySplit[split].push(seq);
        }
      }

      if (ordered.length === 0) {
        minDocLen = 0;
      }

      // Stable sequence order within each split
      for (const name of DATASET_SPLIT_NAMES) {
        sequencesBySplit[name].sort(compareSequences);
      }

      const shards: TokenShard[] = [];
      for (const name of DATASET_SPLIT_NAMES) {
        shards.push(
          ...shardSequences(sequencesBySplit[name], name, shardSizeSequences)
        );
      }

      const tokensPerSplit = emptySplitCounts();
      const sequencesPerSplit = emptySplitCounts();
      let sequenceCount = 0;
      let tokenCount = 0;
      for (const shard of shards) {
        sequencesPerSplit[shard.split] += shard.sequenceCount;
        tokensPerSplit[shard.split] += shard.tokenCount;
        sequenceCount += shard.sequenceCount;
        tokenCount += shard.tokenCount;
      }

      const statistics: DatasetBuildStatistics = {
        documentCount: ordered.length,
        sequenceCount,
        tokenCount,
        shardCount: shards.length,
        tokensPerSplit,
        sequencesPerSplit,
        documentsPerSplit,
        meanSequenceValidTokens:
          sequenceCount === 0 ? 0 : totalValid / sequenceCount,
        maxDocumentTokenLength: ordered.length === 0 ? 0 : maxDocLen,
        minDocumentTokenLength: ordered.length === 0 ? 0 : minDocLen,
      };

      const sourceDatasets = [...sourceSet].sort();
      const vocabularyManifest = buildVocabularyManifest();

      const manifest: TrainingDatasetManifest = {
        schemaVersion: DATASET_BUILDER_SCHEMA_VERSION,
        datasetId: options.datasetId,
        createdAt: options.createdAt,
        tokenizerVersion: TOKENIZER_SCHEMA_VERSION,
        corpusSchemaVersion:
          options.corpusSchemaVersion ?? CORPUS_SCHEMA_VERSION,
        vocabularyVersion: VOCABULARY_MANIFEST_VERSION,
        knowledgeCatalogVersion:
          options.knowledgeCatalogVersion ?? KNOWLEDGE_SCHEMA_VERSION,
        datasetBuilderVersion: DATASET_BUILDER_SCHEMA_VERSION,
        sourceDatasets,
        packing,
        split: splitConfig,
        shardSizeSequences,
        shardIds: shards.map((s) => s.id),
        statistics,
      };

      const build: TrainingDatasetBuild = {
        manifest,
        vocabularyManifest,
        shards,
        statistics,
        serialize() {
          return canonicalStringify({
            manifest,
            vocabularyManifest,
            shards,
          });
        },
      };

      return build;
    },
  };

  return builder;
}
