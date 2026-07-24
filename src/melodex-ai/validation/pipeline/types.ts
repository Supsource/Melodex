import type { CorpusDocument } from '../../corpus/document/types';
import type { ValidationContext, ValidationOptions } from '../context/types';
import type { ValidationResult } from '../result/types';
import type { ValidationRule } from '../rules/types';
import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';

/**
 * How a pipeline combines rule findings.
 */
export type PipelineAggregationMode =
  /** Run all rules; collect every error and warning. */
  | 'collect_all'
  /** Stop scheduling further rules after the first error-producing rule (order-dependent). */
  | 'fail_fast';

/**
 * Immutable registration of a rule into a pipeline.
 */
export interface RuleRegistration {
  rule: ValidationRule;
  /** When false, the rule is skipped. Default: true. */
  enabled?: boolean;
  /** Lower runs earlier. Default: 0. */
  priority?: number;
}

/**
 * Modular validator pipeline: rules are added independently.
 *
 * This is an interface-only contract. Concrete pipelines (arrays, builders)
 * are implemented by future runtime packages—not here.
 */
export interface ValidatorPipeline {
  /** Currently registered rules (enabled and disabled). */
  readonly registrations: readonly RuleRegistration[];

  readonly aggregation: PipelineAggregationMode;

  /** Return a new pipeline with an additional rule registration. */
  withRule(registration: RuleRegistration): ValidatorPipeline;

  /** Return a new pipeline without the rule id. */
  withoutRule(ruleId: string): ValidatorPipeline;

  /** Return a new pipeline with aggregation mode changed. */
  withAggregation(mode: PipelineAggregationMode): ValidatorPipeline;

  /**
   * Execute all enabled rules against a document.
   * Runtime implementations perform the work; architecture only declares the signature.
   */
  validate(
    document: CorpusDocument,
    knowledge: KnowledgeRegistry,
    options?: ValidationOptions
  ): ValidationResult;
}

/**
 * Entry façade used by tokenizers / trainers / editors.
 * Typically wraps a {@link ValidatorPipeline} plus a default rule set.
 */
export interface CorpusValidator {
  /**
   * Validate a corpus document before any AI or dataset consumer may use it.
   */
  validate(context: ValidationContext): ValidationResult;

  /** Underlying pipeline for inspection / extension. */
  readonly pipeline: ValidatorPipeline;
}

/**
 * Factory contract for building pipelines from descriptors + rule implementations.
 * No default factory is provided in this package.
 */
export interface ValidatorPipelineFactory {
  create(registrations?: readonly RuleRegistration[]): ValidatorPipeline;
}
