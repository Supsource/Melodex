/**
 * Declarative feature flags for what a dataset can provide.
 *
 * Capabilities describe **source material**, not Melodex corpus completeness.
 * Importers map capable fields into `CorpusDocument` where possible.
 */
export interface DatasetCapabilities {
  /** Contains MIDI or equivalent note events. */
  midi: boolean;
  /** Contains audio waveforms / stems. */
  audio: boolean;
  /** Chord labels or progressions available. */
  chords: boolean;
  /** Section / arrangement structure labels. */
  sections: boolean;
  /** Lyric text aligned or unaligned. */
  lyrics: boolean;
  /** Explicit tempo / tempo-map information. */
  tempo: boolean;
  /** Multiple parallel tracks / stems / parts. */
  multiTrack: boolean;
  /** Per-track or per-clip instrument labels. */
  instrumentLabels: boolean;
  /** Genre labels at piece or segment level. */
  genreLabels: boolean;
  /** Mood / emotion labels. */
  moodLabels: boolean;
  /** Key / scale / tonal center labels. */
  keyLabels?: boolean;
  /** Time-signature annotations. */
  timeSignatureLabels?: boolean;
  /** Aligned audio↔MIDI or similar. */
  alignedModalities?: boolean;
}

/**
 * Well-known capability keys for querying the registry.
 */
export type DatasetCapabilityKey = keyof DatasetCapabilities;

/**
 * Helper descriptor for documentation / UI (not runtime logic).
 */
export const DATASET_CAPABILITY_CATALOG: readonly {
  key: DatasetCapabilityKey;
  label: string;
  description: string;
}[] = [
  { key: 'midi', label: 'MIDI', description: 'Note events or MIDI files.' },
  { key: 'audio', label: 'Audio', description: 'Waveform or stem audio.' },
  { key: 'chords', label: 'Chords', description: 'Chord symbols or progressions.' },
  { key: 'sections', label: 'Sections', description: 'Form / arrangement regions.' },
  { key: 'lyrics', label: 'Lyrics', description: 'Lyric text.' },
  { key: 'tempo', label: 'Tempo', description: 'BPM or tempo maps.' },
  { key: 'multiTrack', label: 'Multi-track', description: 'Multiple tracks or stems.' },
  {
    key: 'instrumentLabels',
    label: 'Instrument Labels',
    description: 'Instrument identity annotations.',
  },
  { key: 'genreLabels', label: 'Genre Labels', description: 'Genre annotations.' },
  { key: 'moodLabels', label: 'Mood Labels', description: 'Mood / emotion annotations.' },
  { key: 'keyLabels', label: 'Key Labels', description: 'Key / scale annotations.' },
  {
    key: 'timeSignatureLabels',
    label: 'Time Signature Labels',
    description: 'Meter annotations.',
  },
  {
    key: 'alignedModalities',
    label: 'Aligned Modalities',
    description: 'Cross-modal alignment (e.g. audio↔MIDI).',
  },
] as const;
