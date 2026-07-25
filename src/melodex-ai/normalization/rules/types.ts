import type { CorpusDocument } from '../../corpus/document/types';
import type { NormalizationContext } from '../context/types';
import type { NormalizationTransform } from '../transform/types';
import type { ValidationError } from '../../validation/error/types';

/**
 * Output of a single rule application.
 *
 * If {@link transforms} is empty, {@link document} must be reference-equal
 * or deep-equal to the input (idempotent no-op).
 */
export interface NormalizationRuleResult {
  /** Document after this rule (may be the same object if unchanged). */
  document: CorpusDocument;
  /** Field-level transforms applied by this rule. */
  transforms: readonly NormalizationTransform[];
  /** Non-fatal issues (skipped defaults, unknown aliases, …). */
  warnings?: readonly ValidationError[];
}

/**
 * Independent normalization rule.
 *
 * Rules standardize existing information or fill **documented** defaults.
 * They must never invent notes, clips, harmony spans, or automation points.
 *
 * Idempotency contract: `normalize(normalize(doc))` yields no further transforms
 * for the same context/profile.
 */
export interface NormalizationRule {
  readonly id: string;
  readonly description: string;
  readonly tags?: readonly string[];
  /**
   * Apply the rule. Return the (possibly unchanged) document plus transforms.
   * Implementations live outside this architecture package.
   */
  normalize(context: NormalizationContext): NormalizationRuleResult;
}

/**
 * Descriptor for cataloging rules without binding an implementation.
 */
export interface NormalizationRuleDescriptor {
  id: string;
  description: string;
  tags?: readonly string[];
  /** True if the rule may fill documented defaults (still no content invention). */
  mayApplyDefaults?: boolean;
}

/**
 * Core rule catalog (descriptors only—no implementations).
 */
export const CORE_NORMALIZATION_RULE_CATALOG: readonly NormalizationRuleDescriptor[] =
  [
    {
      id: 'core.canonical_section_names',
      description:
        'Map free-form arrangement region names/kinds to canonical ArrangementRegionKind values via documented aliases.',
      tags: ['timeline', 'sections'],
      mayApplyDefaults: false,
    },
    {
      id: 'core.instrument_id_mapping',
      description:
        'Rewrite legacy / alias instrument ids to Knowledge Layer InstrumentIds.',
      tags: ['knowledge', 'tracks'],
      mayApplyDefaults: false,
    },
    {
      id: 'core.role_mapping',
      description:
        'Rewrite legacy role labels to MusicalRole canonical values.',
      tags: ['knowledge', 'tracks'],
      mayApplyDefaults: false,
    },
    {
      id: 'core.default_mood_assignment',
      description:
        'When moodIds are empty, assign profile-documented default MoodIds only.',
      tags: ['metadata', 'defaults'],
      mayApplyDefaults: true,
    },
    {
      id: 'core.default_genre_assignment',
      description:
        'When genreIds are empty, assign profile-documented default GenreIds only.',
      tags: ['metadata', 'defaults'],
      mayApplyDefaults: true,
    },
    {
      id: 'core.tempo_normalization',
      description:
        'Ensure tempo map canonical form (e.g. span at tick 0 or defaultBpm from documented defaults).',
      tags: ['timeline'],
      mayApplyDefaults: true,
    },
    {
      id: 'core.track_ordering',
      description:
        'Sort tracks by order field and reindex order densely (0..n-1).',
      tags: ['tracks'],
      mayApplyDefaults: false,
    },
    {
      id: 'core.clip_ordering',
      description:
        'Sort flat clips by track order then startTick then id.',
      tags: ['clips'],
      mayApplyDefaults: false,
    },
    {
      id: 'core.note_sorting',
      description:
        'Sort notes within each MIDI/hybrid clip by startTick, pitch, id.',
      tags: ['clips', 'notes'],
      mayApplyDefaults: false,
    },
    {
      id: 'core.missing_metadata_defaults',
      description:
        'Fill empty optional metadata fields from documented defaults (tags, locale)—never musical events.',
      tags: ['metadata', 'defaults'],
      mayApplyDefaults: true,
    },
  ] as const;
