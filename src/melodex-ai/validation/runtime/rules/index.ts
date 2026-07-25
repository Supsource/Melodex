import type { ValidationRule } from '../../rules/types';
import {
  chordExistsRule,
  genreMoodExistsRule,
  instrumentExistsRule,
  roleExistsRule,
  techniqueExistsRule,
  timeSignatureExistsRule,
} from './knowledgeRefs';
import {
  clipKindMatchesContentRule,
  notesInsideClipRule,
  positiveDurationsRule,
  validNoteRangeRule,
} from './notesAndClips';
import {
  noInvalidOverlappingClipsRule,
  trackRefsResolveRule,
} from './refs';
import { requiredMetadataRule, schemaPinsRule } from './schemaAndMetadata';
import {
  tempoCoverageRule,
  tempoMapStartsAtZeroRule,
  timelineIntegrityRule,
} from './timeline';
import { uniqueIdsRule } from './uniqueIds';

/** Default core validation rules in recommended execution order. */
export const CORE_VALIDATION_RULES: readonly ValidationRule[] = [
  schemaPinsRule,
  requiredMetadataRule,
  uniqueIdsRule,
  instrumentExistsRule,
  roleExistsRule,
  techniqueExistsRule,
  chordExistsRule,
  genreMoodExistsRule,
  timeSignatureExistsRule,
  validNoteRangeRule,
  positiveDurationsRule,
  notesInsideClipRule,
  clipKindMatchesContentRule,
  timelineIntegrityRule,
  tempoMapStartsAtZeroRule,
  tempoCoverageRule,
  trackRefsResolveRule,
  noInvalidOverlappingClipsRule,
];
