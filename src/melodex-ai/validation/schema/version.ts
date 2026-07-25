/**
 * Schema version for the Melodex AI Validation Layer contracts.
 *
 * Versioning policy:
 * - Major: incompatible result / rule / pipeline shape changes
 * - Minor: new error codes, new core rule ids, additive context fields
 * - Patch: documentation clarifications
 */
export const VALIDATION_SCHEMA_VERSION = '1.0.0' as const;

export type ValidationSchemaVersion = typeof VALIDATION_SCHEMA_VERSION;
