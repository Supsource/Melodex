import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { ValidationContext, ValidationOptions } from '../context/types';
import type {
  CorpusValidator,
  PipelineAggregationMode,
  RuleRegistration,
  ValidatorPipeline,
} from '../pipeline/types';
import type { ValidationResult } from '../result/types';
import type { ValidationRule } from '../rules/types';
import { createValidatorPipeline, registerRules } from './pipeline';
import { CORE_VALIDATION_RULES } from './rules';

export interface CreateCorpusValidatorOptions {
  /** Knowledge registry used for ID lookups (typically from createKnowledgeRuntime). */
  knowledge: KnowledgeRegistry;
  /** Replace the default core rule set. */
  rules?: readonly ValidationRule[];
  /** Extra rules appended after core (or after `rules`). */
  additionalRules?: readonly ValidationRule[];
  /** Disable specific rule ids in the default set. */
  disabledRuleIds?: readonly string[];
  aggregation?: PipelineAggregationMode;
  /** Default options applied on every validate() unless overridden. */
  defaultOptions?: ValidationOptions;
}

class BoundCorpusValidator implements CorpusValidator {
  readonly pipeline: ValidatorPipeline;
  private readonly boundKnowledge: KnowledgeRegistry;
  private readonly defaultOptions: ValidationOptions | undefined;

  constructor(
    pipeline: ValidatorPipeline,
    knowledge: KnowledgeRegistry,
    defaultOptions?: ValidationOptions
  ) {
    this.pipeline = pipeline;
    this.boundKnowledge = knowledge;
    this.defaultOptions = defaultOptions;
  }

  validate(context: ValidationContext): ValidationResult {
    const options: ValidationOptions = {
      ...this.defaultOptions,
      ...context.options,
    };
    if (context.expectedCorpusSchema !== undefined) {
      options.expectedCorpusSchema = context.expectedCorpusSchema;
    }
    if (context.expectedKnowledgeSchema !== undefined) {
      options.expectedKnowledgeSchema = context.expectedKnowledgeSchema;
    }
    return this.pipeline.validate(
      context.document,
      context.knowledge ?? this.boundKnowledge,
      options
    );
  }
}

/**
 * Create a working CorpusValidator wired to Knowledge Runtime lookups.
 *
 * Rules are modular: disable via `disabledRuleIds`, extend via `additionalRules`,
 * or replace via `rules`. Pipeline supports `withRule` / `withoutRule`.
 */
export function createCorpusValidator(
  options: CreateCorpusValidatorOptions
): CorpusValidator {
  const baseRules = options.rules ?? CORE_VALIDATION_RULES;
  const disabled = new Set(options.disabledRuleIds ?? []);
  const filtered = baseRules.filter((r) => !disabled.has(r.id));
  const extra = options.additionalRules ?? [];
  const allRules = extra.length === 0 ? filtered : [...filtered, ...extra];

  const registrations: RuleRegistration[] = registerRules(allRules);
  const pipeline = createValidatorPipeline(
    registrations,
    options.aggregation ?? 'collect_all'
  );

  return new BoundCorpusValidator(
    pipeline,
    options.knowledge,
    options.defaultOptions
  );
}
