import type { CorpusDocument } from '../../corpus/document/types';
import type { PromptProvider, ProjectExample } from '../types/example';

export interface AddProjectDocumentOptions {
  /** Optional train/validation/test label stamped into example metadata. */
  readonly split?: string;
  /** Extra tags merged into example metadata. */
  readonly tags?: readonly string[];
}

export interface CreateProjectDatasetGeneratorOptions {
  /** Immutable dataset identity. */
  readonly datasetId: string;
  /**
   * ISO-8601 creation timestamp.
   * Required for reproducibility — do not use wall-clock in CI builds.
   */
  readonly createdAt: string;
  /**
   * Prompt providers to run per document.
   * Defaults to template + rule providers (deterministic).
   * Do not include the LLM stub unless you handle its throw.
   */
  readonly providers?: readonly PromptProvider[];
}

export interface ProjectDatasetBuild {
  readonly datasetId: string;
  readonly createdAt: string;
  readonly examples: readonly ProjectExample[];
  /** JSONL serialization of all examples (deterministic). */
  serialize(): string;
}

/**
 * Accumulates CorpusDocuments and emits prompt → project training pairs.
 * Does not train or call external LLMs.
 */
export interface ProjectDatasetGenerator {
  add(document: CorpusDocument, options?: AddProjectDocumentOptions): this;
  readonly size: number;
  generate(): ProjectDatasetBuild;
}
