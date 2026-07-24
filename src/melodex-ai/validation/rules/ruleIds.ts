/**
 * Stable ids for core validation rules.
 * Custom rules must not collide; prefer `custom.<module>.<name>`.
 */
export enum CoreValidationRuleId {
  InstrumentExists = 'core.instrument_exists',
  RoleExists = 'core.role_exists',
  TechniqueExists = 'core.technique_exists',
  ChordExists = 'core.chord_exists',
  ScaleExists = 'core.scale_exists',
  KeyExists = 'core.key_exists',
  GenreExists = 'core.genre_exists',
  MoodExists = 'core.mood_exists',
  TimeSignatureExists = 'core.time_signature_exists',
  NotesInsideClip = 'core.notes_inside_clip',
  PositiveDurations = 'core.positive_durations',
  ValidNoteRange = 'core.valid_note_range',
  TempoMapStartsAtZero = 'core.tempo_map_starts_at_zero',
  TempoCoverage = 'core.tempo_coverage',
  NoInvalidOverlappingClips = 'core.no_invalid_overlapping_clips',
  ClipKindMatchesContent = 'core.clip_kind_matches_content',
  TrackRefsResolve = 'core.track_refs_resolve',
  SchemaPinsPresent = 'core.schema_pins_present',
  UniqueIds = 'core.unique_ids',
}
