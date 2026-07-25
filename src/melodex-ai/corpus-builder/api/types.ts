import type { KnowledgeRegistry } from '../../knowledge';
import type { DatasetImportOptions } from '../../datasets';
import type { CreateDatasetBuilderOptions } from '../../dataset-builder';
import type { UnifiedCorpusBuild } from '../types/report';

export interface UnifiedSourceConfig {
  /** Local dataset root (required to import this source). */
  readonly rootDir: string;
  /** Optional import filters forwarded to the source importer. */
  readonly importOptions?: DatasetImportOptions;
}

export interface CreateUnifiedCorpusBuilderOptions {
  /** Immutable unified corpus identity. */
  readonly corpusId: string;
  /**
   * ISO-8601 creation timestamp.
   * Required for reproducibility — do not use wall-clock in CI builds.
   */
  readonly createdAt: string;
  /** Enabled source roots. Omit a key to skip that dataset. */
  readonly sources: {
    readonly maestro?: UnifiedSourceConfig;
    readonly pop909?: UnifiedSourceConfig;
    readonly slakh2100?: UnifiedSourceConfig;
  };
  readonly knowledge?: KnowledgeRegistry;
  /** Run per-source importer analytics (default true). */
  readonly runSourceAnalytics?: boolean;
  /** Defaults for {@link UnifiedCorpusBuild.toDatasetBuild}. */
  readonly datasetBuilderDefaults?: Partial<
    Pick<
      CreateDatasetBuilderOptions,
      'packing' | 'shardSizeSequences' | 'split' | 'tokenizer'
    >
  >;
}

/**
 * Orchestrates MAESTRO + POP909 + Slakh2100 → one canonical corpus.
 */
export interface UnifiedCorpusBuilder {
  /** Import all configured sources, normalize (via importers), merge, report. */
  build(): Promise<UnifiedCorpusBuild>;
}
