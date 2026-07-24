import type { ValidationContext } from '../context/types';
import type { ValidationError } from '../error/types';

/**
 * Reusable validation rule contract.
 *
 * Rules are pure with respect to the corpus: they read {@link ValidationContext}
 * and return findings. This package defines the interface only—no rule bodies.
 */
export interface ValidationRule {
  /** Stable id, e.g. `core.instrument_exists` or `custom.my_model.foo`. */
  readonly id: string;
  /** Human description for docs / UI. */
  readonly description: string;
  /**
   * Optional tags for filtering pipelines (e.g. `knowledge`, `timeline`, `clips`).
   */
  readonly tags?: readonly string[];
  /**
   * Evaluate the rule. Return zero or more findings.
   * Implementations live outside this architecture package.
   */
  check(context: ValidationContext): readonly ValidationError[];
}

/**
 * Descriptor for cataloging rules without binding an implementation.
 * Useful for documentation, UI rule pickers, and remote rule manifests.
 */
export interface ValidationRuleDescriptor {
  id: string;
  description: string;
  tags?: readonly string[];
  /**
   * Error codes this rule is expected to emit (documentation contract).
   */
  emitsCodes?: readonly string[];
}

/**
 * Catalog of core rule descriptors (no implementations).
 * Future runtimes register concrete {@link ValidationRule} instances by these ids.
 */
export const CORE_RULE_CATALOG: readonly ValidationRuleDescriptor[] = [
  {
    id: 'core.instrument_exists',
    description: 'Every non-null track.instrumentId resolves in the knowledge registry.',
    tags: ['knowledge', 'tracks'],
    emitsCodes: ['UNKNOWN_INSTRUMENT'],
  },
  {
    id: 'core.role_exists',
    description: 'Every track.role is a known MusicalRole / RoleDefinition.',
    tags: ['knowledge', 'tracks'],
    emitsCodes: ['UNKNOWN_ROLE'],
  },
  {
    id: 'core.technique_exists',
    description: 'Clip techniqueIds and control techniqueIds resolve in knowledge.',
    tags: ['knowledge', 'clips'],
    emitsCodes: ['UNKNOWN_TECHNIQUE'],
  },
  {
    id: 'core.chord_exists',
    description: 'Harmony span chordIds resolve in knowledge.',
    tags: ['knowledge', 'harmony'],
    emitsCodes: ['UNKNOWN_CHORD'],
  },
  {
    id: 'core.scale_exists',
    description: 'Harmony span scaleIds resolve in knowledge.',
    tags: ['knowledge', 'harmony'],
    emitsCodes: ['UNKNOWN_SCALE'],
  },
  {
    id: 'core.key_exists',
    description: 'Harmony span keyIds resolve in knowledge.',
    tags: ['knowledge', 'harmony'],
    emitsCodes: ['UNKNOWN_KEY'],
  },
  {
    id: 'core.genre_exists',
    description: 'Metadata genreIds resolve in knowledge.',
    tags: ['knowledge', 'metadata'],
    emitsCodes: ['UNKNOWN_GENRE'],
  },
  {
    id: 'core.mood_exists',
    description: 'Metadata moodIds resolve in knowledge.',
    tags: ['knowledge', 'metadata'],
    emitsCodes: ['UNKNOWN_MOOD'],
  },
  {
    id: 'core.time_signature_exists',
    description: 'Meter span timeSignatureIds resolve in knowledge.',
    tags: ['knowledge', 'timeline'],
    emitsCodes: ['UNKNOWN_TIME_SIGNATURE'],
  },
  {
    id: 'core.notes_inside_clip',
    description: 'Note start+duration fits within the clip length (clip-relative).',
    tags: ['clips'],
    emitsCodes: ['NOTE_OUTSIDE_CLIP'],
  },
  {
    id: 'core.positive_durations',
    description: 'Clip lengths and note durations are positive.',
    tags: ['clips', 'timeline'],
    emitsCodes: ['NEGATIVE_DURATION'],
  },
  {
    id: 'core.valid_note_range',
    description: 'Note pitches are in MIDI [0, 127].',
    tags: ['clips'],
    emitsCodes: ['INVALID_NOTE_RANGE'],
  },
  {
    id: 'core.tempo_map_starts_at_zero',
    description: 'At least one tempo span starts at tick 0, or defaultBpm is set.',
    tags: ['timeline'],
    emitsCodes: ['TEMPO_MAP_NOT_STARTING_AT_ZERO', 'MISSING_TEMPO'],
  },
  {
    id: 'core.tempo_coverage',
    description: 'Document length is covered by tempo information when required.',
    tags: ['timeline'],
    emitsCodes: ['MISSING_TEMPO', 'INVALID_TIMELINE'],
  },
  {
    id: 'core.no_invalid_overlapping_clips',
    description: 'Clips on the same track do not overlap unless policy allows.',
    tags: ['clips'],
    emitsCodes: ['OVERLAPPING_CLIP_RANGES'],
  },
  {
    id: 'core.clip_kind_matches_content',
    description: 'clip.kind matches content.kind.',
    tags: ['clips'],
    emitsCodes: ['CLIP_KIND_CONTENT_MISMATCH'],
  },
  {
    id: 'core.track_refs_resolve',
    description: 'Clip trackId and automation/relationship refs resolve.',
    tags: ['clips', 'tracks', 'relationships'],
    emitsCodes: ['UNKNOWN_TRACK_REF', 'UNKNOWN_CLIP_REF', 'UNKNOWN_REGION_REF'],
  },
  {
    id: 'core.schema_pins_present',
    description: 'Corpus and knowledge schema versions are present and plausible.',
    tags: ['schema'],
    emitsCodes: ['INVALID_SCHEMA'],
  },
  {
    id: 'core.unique_ids',
    description: 'Track, clip, region, and edge ids are unique within the document.',
    tags: ['document'],
    emitsCodes: ['DUPLICATE_TRACK_ID', 'DUPLICATE_CLIP_ID'],
  },
] as const;
