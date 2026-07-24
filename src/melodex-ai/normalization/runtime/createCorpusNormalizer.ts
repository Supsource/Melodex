import type { KnowledgeRegistry } from '../../knowledge/relationships/graph';
import type { NormalizationDefaults, NormalizationOptions } from '../context/types';
import {
  CORE_NORMALIZATION_PROFILES,
  NormalizationProfileId,
  type NormalizationProfileIdValue,
} from '../profile';
import type { CorpusNormalizer, NormalizationRuleRegistration } from '../pipeline/types';
import type { NormalizationRule } from '../rules/types';
import {
  ALL_CORE_NORMALIZATION_RULES,
  DETERMINISM_RULE_IDS,
} from './rules';
import {
  BoundCorpusNormalizer,
  createNormalizationPipeline,
  registerNormalizationRules,
} from './pipeline';

export interface CreateCorpusNormalizerOptions {
  knowledge: KnowledgeRegistry;
  profileId?: NormalizationProfileIdValue;
  /** Replace profile-selected rules entirely. */
  rules?: readonly NormalizationRule[];
  additionalRules?: readonly NormalizationRule[];
  disabledRuleIds?: readonly string[];
  /** Documented defaults for alias/default-filling rules. */
  defaults?: NormalizationDefaults;
  defaultOptions?: NormalizationOptions;
}

function ruleIdsForProfile(profileId: NormalizationProfileIdValue): Set<string> {
  const profile = CORE_NORMALIZATION_PROFILES.find((p) => p.id === profileId);
  const ids = new Set<string>(profile?.ruleIds ?? []);
  for (const id of DETERMINISM_RULE_IDS) {
    ids.add(id);
  }
  // Custom dataset profiles: use training rules as base + determinism.
  if (!profile && String(profileId).startsWith('dataset.')) {
    const training = CORE_NORMALIZATION_PROFILES.find(
      (p) => p.id === NormalizationProfileId.Training
    );
    for (const id of training?.ruleIds ?? []) {
      ids.add(id);
    }
  }
  return ids;
}

/**
 * Create a working CorpusNormalizer for a given profile.
 *
 * Assumes input documents are already valid. Never invents musical content.
 */
export function createCorpusNormalizer(
  options: CreateCorpusNormalizerOptions
): CorpusNormalizer {
  const profileId = options.profileId ?? NormalizationProfileId.Training;
  const disabled = new Set(options.disabledRuleIds ?? []);

  let rules: NormalizationRule[];
  if (options.rules) {
    rules = [...options.rules];
  } else {
    const enabledIds = ruleIdsForProfile(profileId);
    rules = ALL_CORE_NORMALIZATION_RULES.filter(
      (r) => enabledIds.has(r.id) && !disabled.has(r.id)
    );
  }

  if (options.additionalRules) {
    rules = [...rules, ...options.additionalRules.filter((r) => !disabled.has(r.id))];
  }

  const registrations: NormalizationRuleRegistration[] =
    registerNormalizationRules(rules);
  const pipeline = createNormalizationPipeline(registrations, profileId);

  const boundDefaults = options.defaults;
  const boundOptions = options.defaultOptions;
  const boundKnowledge = options.knowledge;

  const base = new BoundCorpusNormalizer(pipeline);

  return {
    get pipeline() {
      return base.pipeline;
    },
    get profileId() {
      return base.profileId;
    },
    normalize(context) {
      const defaults = context.defaults ?? boundDefaults;
      const opts = context.options ?? boundOptions;
      return base.normalize({
        document: context.document,
        knowledge: context.knowledge ?? boundKnowledge,
        profileId,
        ...(defaults ? { defaults } : {}),
        ...(opts ? { options: opts } : {}),
      });
    },
  };
}
