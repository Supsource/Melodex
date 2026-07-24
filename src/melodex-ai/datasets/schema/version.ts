/**
 * Schema version for Melodex AI Dataset Registry contracts.
 *
 * Versioning policy:
 * - Major: incompatible manifest / registry / importer shape changes
 * - Minor: new capability flags, additive manifest fields
 * - Patch: documentation clarifications
 */
export const DATASET_REGISTRY_SCHEMA_VERSION = '1.0.0' as const;

export type DatasetRegistrySchemaVersion = typeof DATASET_REGISTRY_SCHEMA_VERSION;
