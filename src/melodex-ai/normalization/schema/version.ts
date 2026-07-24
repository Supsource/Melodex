/**
 * Schema version for Melodex AI Normalization Layer contracts.
 *
 * Versioning policy:
 * - Major: incompatible result / transform-log / pipeline shape changes
 * - Minor: new core rule ids, new profile ids, additive context fields
 * - Patch: documentation clarifications
 */
export const NORMALIZATION_SCHEMA_VERSION = '1.0.0' as const;

export type NormalizationSchemaVersion = typeof NORMALIZATION_SCHEMA_VERSION;
