/**
 * Schema version for Melodex AI Corpus Tokenizer contracts.
 *
 * Versioning policy:
 * - Major: incompatible token stream / vocabulary id changes
 * - Minor: additive token types within reserved ranges
 * - Patch: documentation clarifications
 */
export const TOKENIZER_SCHEMA_VERSION = '1.0.0' as const;

export type TokenizerSchemaVersion = typeof TOKENIZER_SCHEMA_VERSION;
