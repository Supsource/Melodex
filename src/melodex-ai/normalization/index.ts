/**
 * Melodex AI — Normalization Layer
 *
 * Contracts for transforming valid CorpusDocuments into consistent canonical form.
 * Architecture only—no runtime normalization implementations.
 *
 * @packageDocumentation
 */

export { NORMALIZATION_SCHEMA_VERSION } from './schema/version';
export type { NormalizationSchemaVersion } from './schema/version';

export * from './result';
export * from './transform';
export * from './context';
export * from './profile';
export * from './rules';
export * from './pipeline';
export * from './registry';
export * from './policy';
