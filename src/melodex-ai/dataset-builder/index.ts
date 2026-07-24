/**
 * Melodex AI — Training Dataset Builder
 *
 * Tokenized CorpusDocuments → versioned training shards + manifests.
 * Does not train or run inference.
 *
 * @packageDocumentation
 */

export {
  DATASET_BUILDER_SCHEMA_VERSION,
  VOCABULARY_MANIFEST_VERSION,
} from './schema/version';
export type {
  DatasetBuilderSchemaVersion,
  VocabularyManifestVersion,
} from './schema/version';

export * from './types';
export * from './api';
export * from './runtime';
