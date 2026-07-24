/**
 * Stable ids for core normalization rules.
 * Custom rules: `custom.<module>.<name>`.
 */
export enum CoreNormalizationRuleId {
  CanonicalSectionNames = 'core.canonical_section_names',
  InstrumentIdMapping = 'core.instrument_id_mapping',
  RoleMapping = 'core.role_mapping',
  DefaultMoodAssignment = 'core.default_mood_assignment',
  DefaultGenreAssignment = 'core.default_genre_assignment',
  TempoNormalization = 'core.tempo_normalization',
  TrackOrdering = 'core.track_ordering',
  ClipOrdering = 'core.clip_ordering',
  NoteSorting = 'core.note_sorting',
  MissingMetadataDefaults = 'core.missing_metadata_defaults',
}
