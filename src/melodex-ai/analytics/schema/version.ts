/**
 * Schema version for Melodex AI Analytics Layer contracts.
 *
 * Versioning policy:
 * - Major: incompatible report / metric / finding shape changes
 * - Minor: new core metric ids, additive report fields
 * - Patch: documentation clarifications
 */
export const ANALYTICS_SCHEMA_VERSION = '1.0.0' as const;

export type AnalyticsSchemaVersion = typeof ANALYTICS_SCHEMA_VERSION;
