import type { CorpusDocument } from '../../corpus/document/types';
import type { CorpusTokenizer } from '../../tokenizer/api/types';
import type { TrainingDatasetBuild } from '../types/manifest';
import type { DatasetSplitName, SplitConfig } from '../types/splits';
import type { SequencePackingConfig } from '../types/packing';

/**
 * Options supplied with each document added to the builder.
 */
export interface AddDocumentOptions {
  /** Explicit split (MAESTRO train/validation/test, etc.). */
  readonly split?: DatasetSplitName;
  /** Source dataset id for provenance aggregation. */
  readonly sourceDataset?: string;
}

export interface CreateDatasetBuilderOptions {
  /** Immutable training dataset identity. */
  readonly datasetId: string;
  /**
   * ISO-8601 creation timestamp.
   * Required for reproducibility — do not use wall-clock in CI builds.
   */
  readonly createdAt: string;
  /** Max packed sequences per shard (default 64). */
  readonly shardSizeSequences?: number;
  readonly packing?: Partial<SequencePackingConfig>;
  readonly split?: SplitConfig;
  /** Declared source datasets (merged with per-document sources). */
  readonly sourceDatasets?: readonly string[];
  /** Optional tokenizer instance (defaults to createCorpusTokenizer()). */
  readonly tokenizer?: CorpusTokenizer;
  /** Override corpus schema version stamped in the manifest. */
  readonly corpusSchemaVersion?: string;
  /** Override knowledge catalog version stamped in the manifest. */
  readonly knowledgeCatalogVersion?: string;
}

/**
 * Accumulates corpus documents and builds versioned training shards.
 */
export interface DatasetBuilder {
  /** Add a validated+normalized corpus document. */
  add(document: CorpusDocument, options?: AddDocumentOptions): this;
  /** Number of documents currently queued. */
  readonly size: number;
  /** Produce deterministic shards + manifests. */
  build(): TrainingDatasetBuild;
}
