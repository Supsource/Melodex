/**
 * Schema version for the Melodex AI Canonical Corpus.
 *
 * Datasets, tokenizers, trainers, and editors must pin against this value.
 *
 * Versioning policy:
 * - Major: incompatible document shape changes
 * - Minor: additive fields, new clip kinds, new corpus edge kinds
 * - Patch: documentation / non-semantic clarifications
 */
export const CORPUS_SCHEMA_VERSION = '1.0.0' as const;

export type CorpusSchemaVersion = typeof CORPUS_SCHEMA_VERSION;

/**
 * Schema pins stamped on every {@link import('../document/types').CorpusDocument}.
 *
 * `knowledgeSchemaVersion` records which Knowledge Layer ontology the document
 * expects for resolving canonical IDs (instruments, chords, roles, …).
 */
export interface CorpusSchemaMeta {
  /** Semver for this corpus document shape. */
  corpusSchemaVersion: CorpusSchemaVersion | string;
  /** Semver for the Knowledge Layer the document's IDs refer to. */
  knowledgeSchemaVersion: string;
  /** Optional pack / dataset slice name. */
  name?: string;
  /** ISO-8601 timestamp when the document was produced or last migrated. */
  createdAt?: string;
}

/**
 * Contract for future schema migrations (interface only—no implementation).
 * Importers must read {@link CorpusSchemaMeta.corpusSchemaVersion} before parse.
 */
export interface CorpusMigration {
  fromVersion: string;
  toVersion: string;
  description?: string;
}
