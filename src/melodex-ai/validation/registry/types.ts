import type { ValidationRule } from '../rules/types';
import type { RuleRegistration, ValidatorPipeline } from '../pipeline/types';

/**
 * Extension point for AI modules and external packages to register
 * custom validators without modifying core Melodex validation contracts.
 *
 * Modules call {@link register} at startup; hosts compose registries into
 * a {@link ValidatorPipeline} via future runtime helpers.
 */
export interface CustomValidatorRegistry {
  /** Register or replace a rule by id. */
  register(rule: ValidationRule, options?: Omit<RuleRegistration, 'rule'>): void;

  /** Remove a previously registered custom rule. */
  unregister(ruleId: string): void;

  /** Snapshot of custom rules only (excludes core catalog implementations). */
  list(): readonly ValidationRule[];

  /** Whether a custom rule id is registered. */
  has(ruleId: string): boolean;
}

/**
 * Host hook: merge core pipeline + custom registry into one pipeline.
 * Interface only—runtime hosts implement composition.
 */
export interface ValidatorExtensionHost {
  readonly custom: CustomValidatorRegistry;

  /**
   * Produce a pipeline that runs core rules then custom rules
   * (or an order defined by priorities).
   */
  createExtendedPipeline(core: ValidatorPipeline): ValidatorPipeline;
}

/**
 * Namespace recommendation for custom rule ids and error codes:
 * - Rule ids: `custom.<module>.<name>`
 * - Error codes: `CUSTOM.<MODULE>_<NAME>` (see CUSTOM_CODE_PREFIX)
 */
export const CUSTOM_RULE_ID_PREFIX = 'custom.' as const;
