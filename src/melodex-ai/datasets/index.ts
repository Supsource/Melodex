/**
 * Melodex AI — Dataset Registry
 *
 * Declarative manifests and registry contracts for supported datasets.
 * Architecture only—no importer or runtime registry implementations.
 *
 * @packageDocumentation
 */

export { DATASET_REGISTRY_SCHEMA_VERSION } from './schema/version';
export type { DatasetRegistrySchemaVersion } from './schema/version';

export * from './primitives';
export * from './capabilities';
export * from './manifest';
export * from './metadata';
export * from './registry';
export * from './importer';
export * from './extension';
