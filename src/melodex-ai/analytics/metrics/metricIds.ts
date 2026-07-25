/**
 * Core corpus / dataset metric ids (descriptors for documentation + extension).
 */
export const CoreMetricId = {
  NoteCount: 'core.note_count',
  TrackCount: 'core.track_count',
  ClipCount: 'core.clip_count',
  DurationTicks: 'core.duration_ticks',
  TempoSummary: 'core.tempo_summary',
  PitchDistribution: 'core.pitch_distribution',
  VelocityDistribution: 'core.velocity_distribution',
  InstrumentUsage: 'core.instrument_usage',
  RoleUsage: 'core.role_usage',
  SectionUsage: 'core.section_usage',
  AverageTracks: 'core.average_tracks',
  AverageNotes: 'core.average_notes',
  AverageDuration: 'core.average_duration',
  GenreDistribution: 'core.genre_distribution',
  MoodDistribution: 'core.mood_distribution',
  InstrumentCoverage: 'core.instrument_coverage',
  ChordCoverage: 'core.chord_coverage',
  SectionCoverage: 'core.section_coverage',
} as const;

export type CoreMetricId = (typeof CoreMetricId)[keyof typeof CoreMetricId];

export const CORE_METRIC_CATALOG: readonly {
  id: CoreMetricId;
  description: string;
  scope: 'corpus' | 'dataset';
}[] = [
  { id: CoreMetricId.NoteCount, description: 'Total MIDI/hybrid notes', scope: 'corpus' },
  { id: CoreMetricId.TrackCount, description: 'Track count', scope: 'corpus' },
  { id: CoreMetricId.ClipCount, description: 'Clip count', scope: 'corpus' },
  { id: CoreMetricId.DurationTicks, description: 'Document duration in ticks', scope: 'corpus' },
  { id: CoreMetricId.TempoSummary, description: 'Tempo span / BPM summary', scope: 'corpus' },
  { id: CoreMetricId.PitchDistribution, description: 'Pitch histogram', scope: 'corpus' },
  { id: CoreMetricId.VelocityDistribution, description: 'Velocity histogram', scope: 'corpus' },
  { id: CoreMetricId.InstrumentUsage, description: 'Instrument id usage', scope: 'corpus' },
  { id: CoreMetricId.RoleUsage, description: 'Musical role usage', scope: 'corpus' },
  { id: CoreMetricId.SectionUsage, description: 'Arrangement section kinds', scope: 'corpus' },
  { id: CoreMetricId.AverageTracks, description: 'Mean tracks per document', scope: 'dataset' },
  { id: CoreMetricId.AverageNotes, description: 'Mean notes per document', scope: 'dataset' },
  { id: CoreMetricId.AverageDuration, description: 'Mean durationTicks per document', scope: 'dataset' },
  { id: CoreMetricId.GenreDistribution, description: 'Genre id frequency', scope: 'dataset' },
  { id: CoreMetricId.MoodDistribution, description: 'Mood id frequency', scope: 'dataset' },
  {
    id: CoreMetricId.InstrumentCoverage,
    description: 'Documents using each instrument',
    scope: 'dataset',
  },
  { id: CoreMetricId.ChordCoverage, description: 'Documents using each chord id', scope: 'dataset' },
  {
    id: CoreMetricId.SectionCoverage,
    description: 'Documents using each section kind',
    scope: 'dataset',
  },
];
