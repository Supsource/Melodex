/**
 * Melodex AI Validation Runtime
 *
 * Executable validator pipeline + core rules over CorpusDocument,
 * resolving knowledge IDs via KnowledgeRegistry (e.g. createKnowledgeRuntime).
 */

export { createCorpusValidator } from './createCorpusValidator';
export type { CreateCorpusValidatorOptions } from './createCorpusValidator';
export { createValidatorPipeline, registerRules } from './pipeline';
export { CORE_VALIDATION_RULES } from './rules';
export { issue, toValidationResult } from './helpers';
