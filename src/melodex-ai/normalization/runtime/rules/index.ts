import type { NormalizationRule } from '../../rules/types';
import { clipOrderingRule } from './clipOrdering';
import { dedupeIdsRule } from './dedupe';
import { instrumentIdMappingRule, roleMappingRule } from './idMapping';
import {
  defaultGenreAssignmentRule,
  defaultMoodAssignmentRule,
  missingMetadataDefaultsRule,
} from './metadata';
import { noteSortingRule } from './noteSorting';
import { canonicalSectionNamesRule } from './sectionNames';
import { stableCollectionOrderingRule } from './stableOrdering';
import { tempoNormalizationRule } from './tempoNormalization';
import { timelineOrderingRule } from './timelineOrdering';
import { trackOrderingRule } from './trackOrdering';

/** All core normalization rules available to the runtime. */
export const ALL_CORE_NORMALIZATION_RULES: readonly NormalizationRule[] = [
  canonicalSectionNamesRule,
  instrumentIdMappingRule,
  roleMappingRule,
  defaultMoodAssignmentRule,
  defaultGenreAssignmentRule,
  tempoNormalizationRule,
  timelineOrderingRule,
  trackOrderingRule,
  clipOrderingRule,
  noteSortingRule,
  missingMetadataDefaultsRule,
  dedupeIdsRule,
  stableCollectionOrderingRule,
];

/** Rules always applied for deterministic serialization (all profiles). */
export const DETERMINISM_RULE_IDS: readonly string[] = [
  timelineOrderingRule.id,
  trackOrderingRule.id,
  clipOrderingRule.id,
  noteSortingRule.id,
  dedupeIdsRule.id,
  stableCollectionOrderingRule.id,
];
