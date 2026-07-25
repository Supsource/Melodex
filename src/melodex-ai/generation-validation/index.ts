/**
 * Melodex AI — Generation Validation
 *
 * Musical health checks on generated MusicProjects before opening the timeline.
 * Not corpus schema validation — empty tracks, density, roles, note ranges, etc.
 *
 * @packageDocumentation
 */

export {
  GENERATION_VALIDATION_SCHEMA_VERSION,
  type GenerationValidationSchemaVersion,
} from './schema';

export * from './types';
export * from './runtime';
