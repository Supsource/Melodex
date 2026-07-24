/**
 * Schema version for Melodex AI Training Dataset Builder contracts.
 *
 * Versioning policy:
 * - Major: incompatible shard / manifest / packing shape changes
 * - Minor: additive statistics or packing modes
 * - Patch: documentation clarifications
 */
export const DATASET_BUILDER_SCHEMA_VERSION = '1.0.0' as const;

export type DatasetBuilderSchemaVersion = typeof DATASET_BUILDER_SCHEMA_VERSION;

/**
 * Vocabulary manifest version produced by the builder.
 * Bump when tokenizer vocabulary assignment changes incompatibly.
 */
export const VOCABULARY_MANIFEST_VERSION = '1.0.0' as const;

export type VocabularyManifestVersion = typeof VOCABULARY_MANIFEST_VERSION;
