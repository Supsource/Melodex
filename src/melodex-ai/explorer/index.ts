/**
 * Melodex AI — Corpus Explorer
 *
 * Internal developer tooling for inspecting CorpusDocuments before
 * tokenization and training. Not part of the user-facing Melodex app.
 *
 * @packageDocumentation
 */

export { EXPLORER_SCHEMA_VERSION } from './schema/version';
export type { ExplorerSchemaVersion } from './schema/version';

export * from './locations';
export * from './inspection';
export * from './navigation';
export * from './diagnostics';
export * from './diff';
export * from './api';
export * from './runtime';
