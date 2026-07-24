/**
 * Schema version for Melodex AI Corpus Explorer contracts.
 *
 * Internal developer tooling—not part of the user-facing Melodex app.
 *
 * Versioning policy:
 * - Major: incompatible inspection / diff / navigation shape changes
 * - Minor: additive fields, new search helpers
 * - Patch: documentation clarifications
 */
export const EXPLORER_SCHEMA_VERSION = '1.0.0' as const;

export type ExplorerSchemaVersion = typeof EXPLORER_SCHEMA_VERSION;
