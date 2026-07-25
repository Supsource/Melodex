import type { DatasetSplitName, SplitConfig } from './splits';
import type { SequencePackingConfig } from './packing';
import type { TokenShard } from './shard';

export interface DatasetBuildStatistics {
  readonly documentCount: number;
  readonly sequenceCount: number;
  readonly tokenCount: number;
  readonly shardCount: number;
  readonly tokensPerSplit: Readonly<Record<DatasetSplitName, number>>;
  readonly sequencesPerSplit: Readonly<Record<DatasetSplitName, number>>;
  readonly documentsPerSplit: Readonly<Record<DatasetSplitName, number>>;
  readonly meanSequenceValidTokens: number;
  readonly maxDocumentTokenLength: number;
  readonly minDocumentTokenLength: number;
}

/**
 * Vocabulary snapshot pinned into every training dataset build.
 */
export interface VocabularyManifest {
  readonly vocabularyVersion: string;
  readonly tokenizerVersion: string;
  readonly padId: number;
  readonly eosId: number;
  readonly unkId: number;
  readonly vocabSizeHint: number;
  readonly ranges: Readonly<
    Record<string, { readonly start: number; readonly end: number }>
  >;
  /** Sorted type name → typeId for core (non-dense) types. */
  readonly typeIds: Readonly<Record<string, number>>;
}

/**
 * Top-level training dataset manifest.
 */
export interface TrainingDatasetManifest {
  readonly schemaVersion: string;
  readonly datasetId: string;
  /** ISO-8601 — must be supplied by builder options for reproducibility. */
  readonly createdAt: string;
  readonly tokenizerVersion: string;
  readonly corpusSchemaVersion: string;
  readonly vocabularyVersion: string;
  readonly knowledgeCatalogVersion: string;
  readonly datasetBuilderVersion: string;
  readonly sourceDatasets: readonly string[];
  readonly packing: SequencePackingConfig;
  readonly split: SplitConfig;
  readonly shardSizeSequences: number;
  readonly shardIds: readonly string[];
  readonly statistics: DatasetBuildStatistics;
}

/**
 * Full in-memory training dataset build artifact.
 */
export interface TrainingDatasetBuild {
  readonly manifest: TrainingDatasetManifest;
  readonly vocabularyManifest: VocabularyManifest;
  readonly shards: readonly TokenShard[];
  readonly statistics: DatasetBuildStatistics;
  /**
   * Canonical JSON text for manifests + shards.
   * Byte-identical across identical builder inputs.
   */
  serialize(): string;
}
