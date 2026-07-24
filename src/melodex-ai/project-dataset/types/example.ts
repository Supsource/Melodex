import type { CorpusDocument } from '../../corpus/document/types';
import type { CorpusDocumentId } from '../../corpus/primitives/ids';
import type { ProjectDatasetSchemaVersion } from '../schema/version';

/**
 * Prompt generation strategy ids.
 * `llm` is reserved for a later milestone — not implemented here.
 */
export type PromptProviderId = 'template' | 'rule' | 'llm';

/**
 * Lineage + generation metadata for a prompt → project pair.
 * Always retains a reference to the source {@link CorpusDocument}.
 */
export interface ProjectExampleMetadata {
  /** Original corpus document identity. */
  readonly documentId: CorpusDocumentId;
  /** Provenance source from the corpus document. */
  readonly source: string;
  /** Optional item id within the source dataset. */
  readonly sourceItemId?: string;
  /** Which prompt provider produced `prompt`. */
  readonly promptProvider: PromptProviderId;
  /** Stable template / rule identifier for reproducibility. */
  readonly promptSpecId: string;
  /** Parent project-dataset id. */
  readonly datasetId: string;
  /** ISO-8601 creation timestamp (caller-supplied for determinism). */
  readonly createdAt: string;
  /** Optional train/validation/test label. */
  readonly split?: string;
  /** Optional free-form tags for filtering. */
  readonly tags?: readonly string[];
}

/**
 * One training pair for the future Project Foundation Model.
 *
 * Input side: natural-language `prompt`.
 * Output side: Melodex AI `project` ({@link CorpusDocument}).
 */
export interface ProjectExample {
  readonly schema: {
    readonly projectDatasetSchemaVersion: ProjectDatasetSchemaVersion;
  };
  /** Deterministic example identity within a dataset. */
  readonly id: string;
  readonly prompt: string;
  /** Canonical Melodex AI project (= CorpusDocument). */
  readonly project: CorpusDocument;
  readonly metadata: ProjectExampleMetadata;
}

/**
 * Context passed to every prompt provider.
 * No wall-clock or randomness — callers must supply fixed values.
 */
export interface PromptContext {
  readonly datasetId: string;
  readonly createdAt: string;
  readonly split?: string;
  readonly exampleIndex: number;
}

/**
 * Result of a single prompt generation.
 */
export interface PromptGeneration {
  readonly prompt: string;
  /** Stable id of the template or rule used. */
  readonly promptSpecId: string;
}

/**
 * Pluggable prompt source. Implementations must be deterministic.
 */
export interface PromptProvider {
  readonly id: PromptProviderId;
  generate(document: CorpusDocument, context: PromptContext): PromptGeneration;
}
