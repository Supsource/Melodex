/**
 * Melodex AI — Canonical Corpus Schema
 *
 * Clip-based DAW project document language for datasets, tokenizers,
 * trainers, inference engines, and AI editors.
 *
 * @packageDocumentation
 */

export { CORPUS_SCHEMA_VERSION } from './schema/version';
export type { CorpusMigration, CorpusSchemaMeta, CorpusSchemaVersion } from './schema/version';

export * from './primitives';
export * from './metadata';
export * from './timeline';
export * from './tracks';
export * from './clips';
export * from './harmony';
export * from './automation';
export * from './relationships';
export * from './document';
