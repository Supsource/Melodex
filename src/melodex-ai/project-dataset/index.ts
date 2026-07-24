/**
 * Melodex AI — Project Dataset Generator
 *
 * CorpusDocument → ProjectExample { prompt, project, metadata } as JSONL.
 * Prompt providers: template, rule (LLM reserved). Deterministic. No training.
 *
 * @packageDocumentation
 */

export {
  PROJECT_DATASET_SCHEMA_VERSION,
  type ProjectDatasetSchemaVersion,
} from './schema';

export * from './types';
export * from './api';
export * from './providers';
export * from './runtime';
