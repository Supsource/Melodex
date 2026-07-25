/**
 * Melodex AI — Project Editor
 *
 * Natural-language partial edits over an existing {@link CorpusDocument}.
 * Preserves unaffected tracks/clips/notes. Fully reversible via op inverses
 * and Melodex history snapshots. No audio rendering. No destructive regen.
 *
 * @packageDocumentation
 */

export {
  PROJECT_EDITOR_SCHEMA_VERSION,
  type ProjectEditorSchemaVersion,
} from './schema';

export * from './types';
export * from './api';
export * from './runtime';
