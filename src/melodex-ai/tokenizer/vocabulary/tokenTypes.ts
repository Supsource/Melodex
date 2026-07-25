/**
 * Canonical token type names for Melodex AI symbolic language.
 */
export const TokenType = {
  // Special
  Pad: 'PAD',
  Eos: 'EOS',
  Unk: 'UNK',

  // Project / metadata
  ProjectStart: 'PROJECT_START',
  ProjectEnd: 'PROJECT_END',
  SchemaCorpus: 'SCHEMA_CORPUS',
  SchemaKnowledge: 'SCHEMA_KNOWLEDGE',
  DocId: 'DOC_ID',
  MetadataStart: 'METADATA_START',
  MetadataEnd: 'METADATA_END',
  Title: 'TITLE',
  Description: 'DESCRIPTION',
  Genre: 'GENRE',
  Mood: 'MOOD',
  Tag: 'TAG',
  Locale: 'LOCALE',
  ProvenanceStart: 'PROVENANCE_START',
  ProvenanceEnd: 'PROVENANCE_END',
  ProvenanceSource: 'PROVENANCE_SOURCE',
  ProvenanceItemId: 'PROVENANCE_ITEM_ID',
  ProvenanceLicense: 'PROVENANCE_LICENSE',

  // Timeline
  TimelineStart: 'TIMELINE_START',
  TimelineEnd: 'TIMELINE_END',
  Ppq: 'PPQ',
  DefaultBpm: 'DEFAULT_BPM',
  LengthTicks: 'LENGTH_TICKS',
  TempoStart: 'TEMPO_START',
  TempoEnd: 'TEMPO_END',
  TempoBpm: 'TEMPO_BPM',
  TimeSignatureStart: 'TIME_SIGNATURE_START',
  TimeSignatureEnd: 'TIME_SIGNATURE_END',
  TimeSignatureId: 'TIME_SIGNATURE_ID',
  MeterNumerator: 'METER_NUMERATOR',
  MeterDenominator: 'METER_DENOMINATOR',
  SectionStart: 'SECTION_START',
  SectionEnd: 'SECTION_END',
  SectionKind: 'SECTION_KIND',
  SectionId: 'SECTION_ID',
  SectionName: 'SECTION_NAME',

  // Track
  TrackStart: 'TRACK_START',
  TrackEnd: 'TRACK_END',
  TrackId: 'TRACK_ID',
  TrackName: 'TRACK_NAME',
  TrackOrder: 'TRACK_ORDER',
  Instrument: 'INSTRUMENT',
  InstrumentNull: 'INSTRUMENT_NULL',
  Role: 'ROLE',

  // Clip
  ClipStart: 'CLIP_START',
  ClipEnd: 'CLIP_END',
  ClipId: 'CLIP_ID',
  ClipKind: 'CLIP_KIND',
  ClipName: 'CLIP_NAME',
  ClipTrackId: 'CLIP_TRACK_ID',
  /** Arrangement region link — preserves section membership in the LM stream. */
  ClipRegionId: 'CLIP_REGION_ID',
  /**
   * Explicit track silence / entrance gap between clips on the same track.
   * Payload: gap length in ticks. Teaches entrances, exits, and rests as structure.
   */
  TrackSilence: 'TRACK_SILENCE',
  /** Melodic phrase begin — Milestone 18 phrase intelligence. */
  PhraseStart: 'PHRASE_START',
  /** Melodic phrase end. */
  PhraseEnd: 'PHRASE_END',

  // Notes / controls / techniques
  NoteOn: 'NOTE_ON',
  NoteOff: 'NOTE_OFF',
  NoteId: 'NOTE_ID',
  Pitch: 'PITCH',
  Velocity: 'VELOCITY',
  Duration: 'DURATION',
  Time: 'TIME',
  Channel: 'CHANNEL',
  Technique: 'TECHNIQUE',
  ControlStart: 'CONTROL_START',
  ControlEnd: 'CONTROL_END',
  ControlId: 'CONTROL_ID',
  Controller: 'CONTROLLER',
  ControlValue: 'CONTROL_VALUE',

  // Harmony
  ChordStart: 'CHORD_START',
  ChordEnd: 'CHORD_END',
  ChordSpanId: 'CHORD_SPAN_ID',
  ChordId: 'CHORD_ID',
  KeyId: 'KEY_ID',
  ScaleId: 'SCALE_ID',
  ChordRoot: 'CHORD_ROOT',
  RomanOrFunction: 'ROMAN_OR_FUNCTION',

  // Shared span helpers
  SpanStartTick: 'SPAN_START_TICK',
  SpanLengthTicks: 'SPAN_LENGTH_TICKS',
  SpanEndTick: 'SPAN_END_TICK',

  // Reserved placeholders (type ids in reserved ranges; not emitted by v1 encoder)
  LyricsReserved: 'LYRICS_RESERVED',
  AutomationReserved: 'AUTOMATION_RESERVED',
  AudioRefReserved: 'AUDIO_REF_RESERVED',
  PluginParamReserved: 'PLUGIN_PARAM_RESERVED',
  EditActionReserved: 'EDIT_ACTION_RESERVED',
} as const;

export type TokenTypeName = (typeof TokenType)[keyof typeof TokenType];
