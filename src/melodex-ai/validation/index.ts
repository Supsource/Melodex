/**
 * Melodex AI — Validation Layer
 *
 * Contracts + runtime for validating CorpusDocument instances before AI / dataset use.
 *
 * @packageDocumentation
 */

export { VALIDATION_SCHEMA_VERSION } from './schema/version';
export type { ValidationSchemaVersion } from './schema/version';

export * from './result';
export * from './error';
export * from './context';
export * from './rules';
export * from './pipeline';
export * from './registry';
export * from './runtime';
