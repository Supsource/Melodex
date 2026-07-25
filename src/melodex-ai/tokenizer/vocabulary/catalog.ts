import { VocabRange } from './ranges';
import { TokenType, type TokenTypeName } from './tokenTypes';

/**
 * Stable typeId assignment for every active token type.
 * Pitch / velocity also have dense sub-ranges for training convenience.
 */
export const TOKEN_TYPE_IDS: Readonly<Record<TokenTypeName, number>> = {
  [TokenType.Pad]: 0,
  [TokenType.Eos]: 1,
  [TokenType.Unk]: 2,

  [TokenType.ProjectStart]: 10,
  [TokenType.ProjectEnd]: 11,
  [TokenType.SchemaCorpus]: 12,
  [TokenType.SchemaKnowledge]: 13,
  [TokenType.DocId]: 14,
  [TokenType.MetadataStart]: 15,
  [TokenType.MetadataEnd]: 16,
  [TokenType.Title]: 17,
  [TokenType.Description]: 18,
  [TokenType.Genre]: 19,
  [TokenType.Mood]: 20,
  [TokenType.Tag]: 21,
  [TokenType.Locale]: 22,
  [TokenType.ProvenanceStart]: 23,
  [TokenType.ProvenanceEnd]: 24,
  [TokenType.ProvenanceSource]: 25,
  [TokenType.ProvenanceItemId]: 26,
  [TokenType.ProvenanceLicense]: 27,

  [TokenType.TimelineStart]: 30,
  [TokenType.TimelineEnd]: 31,
  [TokenType.Ppq]: 32,
  [TokenType.DefaultBpm]: 33,
  [TokenType.LengthTicks]: 34,
  [TokenType.TempoStart]: 35,
  [TokenType.TempoEnd]: 36,
  [TokenType.TempoBpm]: 37,
  [TokenType.TimeSignatureStart]: 38,
  [TokenType.TimeSignatureEnd]: 39,
  [TokenType.TimeSignatureId]: 40,
  [TokenType.MeterNumerator]: 41,
  [TokenType.MeterDenominator]: 42,
  [TokenType.SectionStart]: 43,
  [TokenType.SectionEnd]: 44,
  [TokenType.SectionKind]: 45,
  [TokenType.SectionId]: 46,
  [TokenType.SectionName]: 47,

  [TokenType.TrackStart]: 50,
  [TokenType.TrackEnd]: 51,
  [TokenType.TrackId]: 52,
  [TokenType.TrackName]: 53,
  [TokenType.TrackOrder]: 54,
  [TokenType.Instrument]: 55,
  [TokenType.InstrumentNull]: 56,
  [TokenType.Role]: 57,

  [TokenType.ClipStart]: 60,
  [TokenType.ClipEnd]: 61,
  [TokenType.ClipId]: 62,
  [TokenType.ClipKind]: 63,
  [TokenType.ClipName]: 64,
  [TokenType.ClipTrackId]: 65,
  [TokenType.ClipRegionId]: 66,
  [TokenType.TrackSilence]: 67,
  [TokenType.PhraseStart]: 68,
  [TokenType.PhraseEnd]: 69,

  [TokenType.NoteOn]: 70,
  [TokenType.NoteOff]: 71,
  [TokenType.NoteId]: 72,
  [TokenType.Pitch]: VocabRange.Pitch.start, // base; concrete pitch uses 100+p
  [TokenType.Velocity]: VocabRange.Velocity.start,
  [TokenType.Duration]: 80,
  [TokenType.Time]: 81,
  [TokenType.Channel]: 82,
  [TokenType.Technique]: 83,
  [TokenType.ControlStart]: 84,
  [TokenType.ControlEnd]: 85,
  [TokenType.ControlId]: 86,
  [TokenType.Controller]: 87,
  [TokenType.ControlValue]: 88,

  [TokenType.ChordStart]: 90,
  [TokenType.ChordEnd]: 91,
  [TokenType.ChordSpanId]: 92,
  [TokenType.ChordId]: 93,
  [TokenType.KeyId]: 94,
  [TokenType.ScaleId]: 95,
  [TokenType.ChordRoot]: 96,
  [TokenType.RomanOrFunction]: 97,

  [TokenType.SpanStartTick]: 98,
  [TokenType.SpanLengthTicks]: 99,
  [TokenType.SpanEndTick]: 400,

  [TokenType.LyricsReserved]: VocabRange.Lyrics.start,
  [TokenType.AutomationReserved]: VocabRange.Automation.start,
  [TokenType.AudioRefReserved]: VocabRange.AudioRef.start,
  [TokenType.PluginParamReserved]: VocabRange.PluginParam.start,
  [TokenType.EditActionReserved]: VocabRange.EditAction.start,
};

const ID_TO_TYPE = new Map<number, TokenTypeName>(
  Object.entries(TOKEN_TYPE_IDS).map(([name, id]) => [id, name as TokenTypeName])
);

export function tokenTypeId(type: TokenTypeName): number {
  return TOKEN_TYPE_IDS[type];
}

export function tokenTypeFromId(typeId: number): TokenTypeName | undefined {
  if (typeId >= VocabRange.Pitch.start && typeId <= VocabRange.Pitch.end) {
    return TokenType.Pitch;
  }
  if (typeId >= VocabRange.Velocity.start && typeId <= VocabRange.Velocity.end) {
    return TokenType.Velocity;
  }
  return ID_TO_TYPE.get(typeId);
}

export function pitchTypeId(pitch: number): number {
  const p = Math.max(0, Math.min(127, Math.round(pitch)));
  return VocabRange.Pitch.start + p;
}

export function velocityTypeId(velocity: number): number {
  const v = Math.max(0, Math.min(127, Math.round(velocity)));
  return VocabRange.Velocity.start + v;
}

export function pitchFromTypeId(typeId: number): number {
  return typeId - VocabRange.Pitch.start;
}

export function velocityFromTypeId(typeId: number): number {
  return typeId - VocabRange.Velocity.start;
}

export interface VocabCatalogEntry {
  readonly type: TokenTypeName;
  readonly typeId: number;
  readonly range: VocabRangeName | 'special' | 'structure' | 'value';
  readonly description: string;
}

type VocabRangeName = keyof typeof VocabRange;

/** Documentation catalog of core + reserved vocabulary blocks. */
export const VOCAB_CATALOG: readonly VocabCatalogEntry[] = [
  { type: TokenType.Eos, typeId: 1, range: 'special', description: 'End of sequence' },
  { type: TokenType.ProjectStart, typeId: 10, range: 'structure', description: 'Project begin' },
  { type: TokenType.NoteOn, typeId: 70, range: 'structure', description: 'Note on event' },
  { type: TokenType.NoteOff, typeId: 71, range: 'structure', description: 'Note off event' },
  { type: TokenType.Pitch, typeId: VocabRange.Pitch.start, range: 'Pitch', description: 'Pitch 0–127 dense ids' },
  { type: TokenType.Velocity, typeId: VocabRange.Velocity.start, range: 'Velocity', description: 'Velocity 0–127 dense ids' },
  { type: TokenType.Duration, typeId: 80, range: 'value', description: 'Duration in ticks (payload)' },
  { type: TokenType.LyricsReserved, typeId: VocabRange.Lyrics.start, range: 'Lyrics', description: 'Reserved lyrics range' },
  {
    type: TokenType.AutomationReserved,
    typeId: VocabRange.Automation.start,
    range: 'Automation',
    description: 'Reserved automation range',
  },
  {
    type: TokenType.AudioRefReserved,
    typeId: VocabRange.AudioRef.start,
    range: 'AudioRef',
    description: 'Reserved audio-ref range',
  },
  {
    type: TokenType.PluginParamReserved,
    typeId: VocabRange.PluginParam.start,
    range: 'PluginParam',
    description: 'Reserved plugin-param range',
  },
  {
    type: TokenType.EditActionReserved,
    typeId: VocabRange.EditAction.start,
    range: 'EditAction',
    description: 'Reserved edit-action range',
  },
];
