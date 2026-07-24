export {
  CUSTOM_PROFILE_PREFIX,
  NormalizationProfileId,
} from './types';
export type {
  NormalizationDefaultKind,
  NormalizationProfile,
  NormalizationProfileIdValue,
} from './types';

import type { NormalizationProfile } from './types';
import { NormalizationProfileId } from './types';

/**
 * Catalog of built-in profile descriptors (architecture only).
 * Runtime hosts bind these to concrete rule sets.
 */
export const CORE_NORMALIZATION_PROFILES: readonly NormalizationProfile[] = [
  {
    id: NormalizationProfileId.Training,
    description:
      'Full deterministic canonicalization for datasets and trainers (ordering, IDs, documented defaults).',
    ruleIds: [
      'core.canonical_section_names',
      'core.instrument_id_mapping',
      'core.role_mapping',
      'core.default_mood_assignment',
      'core.default_genre_assignment',
      'core.tempo_normalization',
      'core.track_ordering',
      'core.clip_ordering',
      'core.note_sorting',
      'core.missing_metadata_defaults',
    ],
    allowedDefaults: [
      'metadata.moodIds',
      'metadata.genreIds',
      'metadata.tags',
      'timeline.defaultBpm',
      'track.order',
      'clip.order',
      'note.sort',
      'section.canonicalName',
      'id.canonicalForm',
    ],
  },
  {
    id: NormalizationProfileId.Inference,
    description:
      'Stable, minimal shaping for inference—ordering and ID canonicalization; sparse defaults.',
    ruleIds: [
      'core.instrument_id_mapping',
      'core.role_mapping',
      'core.tempo_normalization',
      'core.track_ordering',
      'core.clip_ordering',
      'core.note_sorting',
    ],
    allowedDefaults: [
      'timeline.defaultBpm',
      'track.order',
      'clip.order',
      'note.sort',
      'id.canonicalForm',
    ],
  },
  {
    id: NormalizationProfileId.Editing,
    description:
      'Light canonicalization for interactive editors; avoid surprising metadata defaults.',
    ruleIds: [
      'core.canonical_section_names',
      'core.instrument_id_mapping',
      'core.role_mapping',
      'core.track_ordering',
      'core.clip_ordering',
      'core.note_sorting',
    ],
    allowedDefaults: [
      'track.order',
      'clip.order',
      'note.sort',
      'section.canonicalName',
      'id.canonicalForm',
    ],
  },
];
