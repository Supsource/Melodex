/**
 * Schema version for the Music Knowledge Layer.
 *
 * Datasets, adapters, and AI models should pin against this value so
 * breaking ontology changes can be detected at load time.
 *
 * Versioning policy:
 * - Major: incompatible entity/edge shape changes
 * - Minor: additive fields, new edge kinds, new open-taxonomy categories
 * - Patch: documentation / non-semantic clarifications
 *
 * 2.0.0 — Must-fix architecture hardening: graph-only relationships,
 * unified TechniqueDefinition, MusicalRole as sole role identity,
 * endpoint-typed edges, branded NormalizedAttribute, canonical ID forms.
 */
export const KNOWLEDGE_SCHEMA_VERSION = '2.0.0' as const;

export type KnowledgeSchemaVersion = typeof KNOWLEDGE_SCHEMA_VERSION;

/**
 * Metadata stamped on serialized knowledge packs and graph snapshots.
 */
export interface KnowledgeSchemaMeta {
  /** Semver string matching {@link KNOWLEDGE_SCHEMA_VERSION} at write time. */
  schemaVersion: KnowledgeSchemaVersion | string;
  /** Optional human-readable pack / catalog name. */
  name?: string;
  /** ISO-8601 timestamp when the pack was produced. */
  createdAt?: string;
}
