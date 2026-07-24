import type { NormalizationRule } from '../rules/types';
import type {
  NormalizationPipeline,
  NormalizationRuleRegistration,
} from '../pipeline/types';
import type { NormalizationProfile } from '../profile/types';

/**
 * Extension point for plugins / AI modules to register custom normalization
 * rules without modifying core Melodex contracts.
 */
export interface CustomNormalizationRegistry {
  register(
    rule: NormalizationRule,
    options?: Omit<NormalizationRuleRegistration, 'rule'>
  ): void;
  unregister(ruleId: string): void;
  list(): readonly NormalizationRule[];
  has(ruleId: string): boolean;
}

/**
 * Host merges core pipeline + custom rules / dataset profiles.
 */
export interface NormalizationExtensionHost {
  readonly custom: CustomNormalizationRegistry;

  /** Register a dataset-specific profile descriptor. */
  registerProfile(profile: NormalizationProfile): void;

  createExtendedPipeline(core: NormalizationPipeline): NormalizationPipeline;
}

export const CUSTOM_NORMALIZATION_RULE_ID_PREFIX = 'custom.' as const;
