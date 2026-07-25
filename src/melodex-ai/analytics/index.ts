/**
 * Melodex AI — Analytics Layer
 *
 * Contracts + runtime for measuring CorpusDocuments and datasets.
 * Does not validate, normalize, or tokenize.
 *
 * @packageDocumentation
 */

export { ANALYTICS_SCHEMA_VERSION } from './schema/version';
export type { AnalyticsSchemaVersion } from './schema/version';

export * from './metrics';
export * from './findings';
export * from './reports';
export * from './context';
export * from './analyzers';
export * from './registry';
export * from './summary';
export * from './runtime';
