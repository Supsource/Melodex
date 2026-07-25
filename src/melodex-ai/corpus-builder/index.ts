/**
 * Melodex AI — Unified Music Corpus Builder
 *
 * Merges MAESTRO + POP909 + Slakh2100 into one canonical CorpusDocument corpus
 * for Dataset Builder / future training. Does not train.
 *
 * @packageDocumentation
 */

export {
  UNIFIED_CORPUS_SCHEMA_VERSION,
  type UnifiedCorpusSchemaVersion,
} from './schema';

export * from './types';
export * from './api';
export * from './runtime';
