/**
 * Melodex AI — Music Knowledge Layer
 *
 * Standalone musical ontology: instruments, roles, techniques, theory objects,
 * genres, moods, and typed relationship-graph contracts.
 *
 * @packageDocumentation
 */

export { KNOWLEDGE_SCHEMA_VERSION } from './schema/version';
export type { KnowledgeSchemaMeta, KnowledgeSchemaVersion } from './schema/version';

export * from './primitives';
export * from './instruments';
export * from './roles';
export * from './techniques';
export * from './theory';
export * from './genres';
export * from './moods';
export * from './relationships';
export * from './catalog';
export * from './runtime';
