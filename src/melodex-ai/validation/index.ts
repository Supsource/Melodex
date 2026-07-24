/**
 * Melodex AI — Validation Layer
 *
 * Contracts for validating CorpusDocument instances before AI / dataset use.
 * Architecture only—no runtime validation implementations.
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
