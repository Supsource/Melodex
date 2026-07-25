/**
 * Melodex AI Normalization Runtime
 *
 * Executable normalization pipeline + core rules for valid CorpusDocuments.
 */

export { createCorpusNormalizer } from './createCorpusNormalizer';
export type { CreateCorpusNormalizerOptions } from './createCorpusNormalizer';
export {
  createNormalizationPipeline,
  registerNormalizationRules,
} from './pipeline';
export {
  ALL_CORE_NORMALIZATION_RULES,
  DETERMINISM_RULE_IDS,
} from './rules';
export { TIMELINE_ORDERING_RULE_ID } from './rules/timelineOrdering';
export { STABLE_COLLECTION_ORDERING_RULE_ID } from './rules/stableOrdering';
export { DEDUPE_IDS_RULE_ID } from './rules/dedupe';
