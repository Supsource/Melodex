import { applyTrackInstrumentSelection, defaultInstrumentForTrackType } from './audio';
import type { InstrumentId } from '../audio/instruments/instrumentRegistry';
import { barsToTicks, syncClipFields } from './clips';
import { PPQ } from './types';
import { secondsToTicks } from './midiRecord';
import { findSectionAtBar, findSectionById, getProjectLength } from './project';
import { TRACK_COLORS } from './trackColors';
import { getTrackClips, setTrackClips } from './tracks';
import type {
  ArrangementSection,
  GeneratedStemSet,
  GenerateInstrumentId,
  GenerateInstrumentRequest,
  JsonValue,
  MidiNoteEvent,
  MidiSkipReason,
  MusicAction,
  MusicProject,
  Track,
  TrackType
} from './types';

const BEATS_PER_BAR = 4;
export const DEFAULT_MAX_TRANSCRIPTION_SECONDS = 60;
export const TRANSCRIPTION_PADDING_SECONDS = 0.5;
const FULL_SONG_NOUN =
  /\b(beat|song|music|arrangement|instrumental|soundtrack|groove|demo|project)\b/i;
const GENERATE_VERB = /\b(generate|create|make|compose|produce|build|sketch|give)\b/i;
const ADD_LAYER = /\badd\b/i;
const FOLLOW_EXISTING =
  /\b(follow(?:ing)?|match(?:ing)?|complement(?:ing)?|like|based on|inspired by)\b/i;
const EXPLICIT_LYRIA = /\b(lyria|generate instrument|audio(?:\s+and\s+|\s*\/\s*)midi)\b/i;

export const GENERATE_INSTRUMENT_IDS: readonly GenerateInstrumentId[] = [
  'electric_bass',
  'synth_lead',
  'piano',
  'pluck',
  'sitar',
  'analog_synth_pad'
] as const;

export interface GenerateInstrumentSpec {
  id: GenerateInstrumentId;
  trackType: TrackType;
  displayName: string;
  stemKey: 'bass' | 'other';
  defaultMonophonic: boolean;
  pitchPick: 'lowest' | 'highest';
  /** Registry id when the track type's default patch is a different instrument. */
  instrumentId?: InstrumentId;
}

export const GENERATE_INSTRUMENT_SPECS: Record<GenerateInstrumentId, GenerateInstrumentSpec> = {
  electric_bass: {
    id: 'electric_bass',
    trackType: 'bass',
    displayName: 'Electric Bass',
    stemKey: 'bass',
    defaultMonophonic: true,
    pitchPick: 'lowest'
  },
  synth_lead: {
    id: 'synth_lead',
    trackType: 'synth_lead',
    displayName: 'Synth Lead',
    stemKey: 'other',
    defaultMonophonic: true,
    pitchPick: 'highest'
  },
  piano: {
    id: 'piano',
    trackType: 'piano',
    displayName: 'Piano',
    stemKey: 'other',
    defaultMonophonic: false,
    pitchPick: 'lowest'
  },
  pluck: {
    id: 'pluck',
    trackType: 'pluck',
    displayName: 'Pluck',
    stemKey: 'other',
    defaultMonophonic: true,
    pitchPick: 'highest'
  },
  sitar: {
    id: 'sitar',
    trackType: 'sitar',
    displayName: 'Sitar',
    stemKey: 'other',
    defaultMonophonic: true,
    pitchPick: 'highest',
    instrumentId: 'sitar'
  },
  analog_synth_pad: {
    id: 'analog_synth_pad',
    trackType: 'pads',
    displayName: 'Analog Synth Pad',
    stemKey: 'other',
    defaultMonophonic: false,
    pitchPick: 'highest',
    instrumentId: 'analogPad'
  }
};

export interface TranscriptionNote {
  midi?: number;
  pitch?: number;
  time: number;
  duration: number;
  velocity?: number;
}

export interface NormalizedGenerateInstrumentAction {
  provider: 'lyria';
  instrument: GenerateInstrumentId;
  prompt: string;
  key: string;
  bpm: number;
  bars: number;
  sectionId?: string;
  trackId?: string;
  monophonic: boolean;
  outputMode: 'midi';
  startBar: number;
  applyProjectBpmKey: boolean;
  requestedBpm?: number;
  requestedKey?: string;
}

export interface InsertGeneratedInstrumentInput {
  generationGroupId: string;
  audioFilePath: string;
  alignedDurationSec: number;
  sampleRate: number;
  notes: MidiNoteEvent[];
  midiFailed: boolean;
  action: NormalizedGenerateInstrumentAction;
  originalDurationSec?: number;
  transcriptionProvider?: 'mirelo';
  transcriptionJobId?: string;
  midiSkipReason?: MidiSkipReason;
  timingApplied?: string;
  tempoBpm?: number;
  generationChildId?: string;
}

export interface InsertGeneratedInstrumentResult {
  project: MusicProject;
  /** False when MIDI could not be produced. The project is unchanged. */
  midiInserted: boolean;
  midiTrackId?: string;
  midiClipId?: string;
}

/** Exact wall-clock length of `bars` at `bpm`. */
export function exactBarsDurationSec(bars: number, bpm: number, beatsPerBar = BEATS_PER_BAR): number {
  const safeBars = Math.max(1, bars);
  const safeBpm = Math.max(1, bpm);
  return (safeBars * Math.max(1, beatsPerBar) * 60) / safeBpm;
}

export function beatsPerBarFromTimeSignature(value: string | undefined): number {
  const match = value?.trim().match(/^(\d+)\s*\//);
  if (!match?.[1]) {
    return BEATS_PER_BAR;
  }
  const beats = Number.parseInt(match[1], 10);
  return Number.isFinite(beats) && beats > 0 ? beats : BEATS_PER_BAR;
}

export function transcriptionWindowSec(input: {
  bars: number;
  bpm: number;
  beatsPerBar?: number;
  maxSeconds?: number;
  paddingSeconds?: number;
}): number {
  const expected = exactBarsDurationSec(input.bars, input.bpm, input.beatsPerBar ?? BEATS_PER_BAR);
  const max = input.maxSeconds ?? DEFAULT_MAX_TRANSCRIPTION_SECONDS;
  const padding = input.paddingSeconds ?? TRANSCRIPTION_PADDING_SECONDS;
  return Math.min(expected + padding, max);
}

export function resolveTranscriptionPlan(input: {
  measuredSec: number;
  bars: number;
  bpm: number;
  beatsPerBar?: number;
  maxSeconds?: number;
}): {
  skip: boolean;
  skipReason?: 'cap';
  windowSec: number;
  needsSlice: boolean;
} {
  const windowSec = transcriptionWindowSec({
    bars: input.bars,
    bpm: input.bpm,
    ...(typeof input.beatsPerBar === 'number' ? { beatsPerBar: input.beatsPerBar } : {}),
    ...(typeof input.maxSeconds === 'number' ? { maxSeconds: input.maxSeconds } : {})
  });
  if (!Number.isFinite(input.measuredSec) || input.measuredSec <= 0) {
    return { skip: true, skipReason: 'cap', windowSec, needsSlice: false };
  }
  return {
    skip: false,
    windowSec,
    needsSlice: input.measuredSec > windowSec + 0.02
  };
}

export interface TimedTranscriptionNote {
  pitch: number;
  start: number;
  end: number;
  velocity?: number;
  instrument?: string;
}

function normalizeInstrumentLabel(label: string | undefined): string {
  return (label ?? '').trim().toLowerCase().replace(/-/g, '_');
}

function isDrumOrVocal(label: string | undefined): boolean {
  const n = normalizeInstrumentLabel(label);
  if (n === 'drums' || n === 'drum' || n === 'voice' || n === 'vocal' || n === 'vocals' || n === 'timpani' || n === 'chromatic_percussion') {
    return true;
  }
  return n.includes('drum') || n.includes('vocal');
}

function hintAliases(hint: string): string[] {
  switch (hint) {
    case 'electric_bass':
      return ['electric_bass', 'acoustic_bass', 'bass'];
    case 'synth_lead':
      return ['synth_lead'];
    case 'piano':
      return ['acoustic_piano', 'electric_piano', 'piano'];
    case 'pluck':
      return ['pluck'];
    case 'analog_synth_pad':
      return ['analog_synth_pad', 'synth_pad', 'pad', 'pads'];
    default:
      return hint ? [hint] : [];
  }
}

function matchesInstrumentHint(label: string | undefined, hint: string): boolean {
  const n = normalizeInstrumentLabel(label);
  if (!n) {
    return false;
  }
  return hintAliases(hint).some((alias) => {
    const a = normalizeInstrumentLabel(alias);
    return n === a || n.includes(a) || a.includes(n);
  });
}

function partDuration(notes: TimedTranscriptionNote[]): number {
  return notes.reduce((sum, note) => sum + Math.max(0, note.end - note.start), 0);
}

export function selectTranscriptionPart(
  notes: TimedTranscriptionNote[],
  hint: string
): TimedTranscriptionNote[] {
  const groups = new Map<string, TimedTranscriptionNote[]>();
  for (const note of notes) {
    if (!(note.pitch >= 0 && note.pitch <= 127) || note.end <= note.start) {
      continue;
    }
    const key = normalizeInstrumentLabel(note.instrument) || 'unknown';
    const list = groups.get(key) ?? [];
    list.push(note);
    groups.set(key, list);
  }
  if (groups.size === 0) {
    return [];
  }
  if (hint.trim().length > 0) {
    const matched: TimedTranscriptionNote[] = [];
    for (const [key, part] of groups) {
      if (isDrumOrVocal(key)) {
        continue;
      }
      if (matchesInstrumentHint(key, hint)) {
        matched.push(...part);
      }
    }
    if (matched.length > 0) {
      return matched;
    }
  }
  const eligible = [...groups.entries()].filter(([key]) => !isDrumOrVocal(key));
  if (eligible.length === 1) {
    return eligible[0]![1];
  }
  eligible.sort((left, right) => {
    if (right[1].length !== left[1].length) {
      return right[1].length - left[1].length;
    }
    return partDuration(right[1]) - partDuration(left[1]);
  });
  return eligible[0]?.[1] ?? [];
}

export function timedNotesToTranscriptionNotes(notes: TimedTranscriptionNote[]): TranscriptionNote[] {
  return notes.map((note) => ({
    pitch: note.pitch,
    time: note.start,
    duration: Math.max(0.02, note.end - note.start),
    ...(typeof note.velocity === 'number' ? { velocity: note.velocity } : {})
  }));
}

export function playheadToStartBar(playheadBars0: number): number {
  if (!Number.isFinite(playheadBars0) || playheadBars0 <= 0) {
    return 1;
  }
  return Math.max(1, Math.floor(playheadBars0) + 1);
}

export function isGenerateInstrumentId(value: unknown): value is GenerateInstrumentId {
  return typeof value === 'string' && (GENERATE_INSTRUMENT_IDS as readonly string[]).includes(value);
}

function mentionIsNegated(text: string, index: number): boolean {
  const before = text.slice(0, index);
  const clause = before.split(/[.,;:!?|—–]/).pop() ?? before;
  return /\b(?:no|without|not|except|excluding)\b/i.test(clause);
}

function firstPositiveMatch(text: string, pattern: RegExp): number | null {
  const re = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (!mentionIsNegated(text, match.index)) {
      return match.index;
    }
  }
  return null;
}

const INSTRUMENT_DETECTORS: ReadonlyArray<{ id: GenerateInstrumentId; pattern: RegExp }> = [
  { id: 'sitar', pattern: /\bsitars?\b/i },
  { id: 'pluck', pattern: /\bplucks?\b/i },
  { id: 'synth_lead', pattern: /\b(?:synth leads?|lead lines?|lead synths?|lead melodies|lead riffs?)\b/i },
  { id: 'piano', pattern: /\bpianos?\b/i },
  { id: 'electric_bass', pattern: /\b(?:basslines?|bass lines?|sub[- ]?basses|sub[- ]?bass|electric basses|electric bass|basses|bass)\b/i }
];

export function detectGenerateInstrumentId(prompt: string): GenerateInstrumentId | null {
  const text = prompt.toLowerCase();
  for (const detector of INSTRUMENT_DETECTORS) {
    if (firstPositiveMatch(text, detector.pattern) === null) {
      continue;
    }
    if (detector.id === 'electric_bass' && firstPositiveMatch(text, /\b(?:drums?|kicks?)\b/i) !== null) {
      continue;
    }
    if (detector.id === 'piano') {
      const pianoContext = /\b(?:line|part|riff|melody|clip|phrase|figure)\b/.test(text)
        || (GENERATE_VERB.test(text) && !FULL_SONG_NOUN.test(text));
      if (!pianoContext) {
        continue;
      }
    }
    return detector.id;
  }
  return null;
}

/**
 * Isolated Lyria instrument clip — not a full song and not a native add_instrument follow-layer.
 */
export function isGenerateInstrumentPrompt(prompt: string): boolean {
  const t = prompt.trim();
  if (t.length === 0) {
    return false;
  }
  if (EXPLICIT_LYRIA.test(t)) {
    return true;
  }
  if (FULL_SONG_NOUN.test(t)) {
    return false;
  }
  if (ADD_LAYER.test(t) && !GENERATE_VERB.test(t)) {
    return false;
  }
  if (ADD_LAYER.test(t) && FOLLOW_EXISTING.test(t)) {
    return false;
  }
  if (!GENERATE_VERB.test(t)) {
    return false;
  }
  return detectGenerateInstrumentId(t) != null;
}

export function extractBarsFromText(prompt: string): number | null {
  const match = prompt.match(/\b(\d{1,3})\s*-?\s*bars?\b/i);
  if (!match?.[1]) {
    return null;
  }
  const bars = Number.parseInt(match[1], 10);
  if (!Number.isFinite(bars) || bars < 1 || bars > 128) {
    return null;
  }
  return bars;
}

export function extractKeyFromText(prompt: string): string | null {
  const match = prompt.match(/\b([A-G])([#b])?\s*(minor|major|min|maj)\b/i);
  if (!match?.[1] || !match[3]) {
    return null;
  }
  const tonic = `${match[1].toUpperCase()}${match[2] ?? ''}`;
  const mode = match[3].toLowerCase().startsWith('min') ? 'minor' : 'major';
  return `${tonic} ${mode}`;
}

export function extractBpmFromGeneratePrompt(prompt: string): number | null {
  const match = prompt.match(/\b(\d{2,3})\s*bpm\b/i) ?? prompt.match(/\bat\s+(\d{2,3})\b/i);
  if (!match?.[1]) {
    return null;
  }
  const bpm = Number.parseInt(match[1], 10);
  if (bpm < 40 || bpm > 240) {
    return null;
  }
  return bpm;
}

export function extractStylePrompt(prompt: string, instrument: GenerateInstrumentId): string {
  const cleaned = prompt
    .replace(/\b(generate|create|make|compose|produce|build|sketch)\b/gi, ' ')
    .replace(/\b(\d{1,3})\s*-?\s*bars?\b/gi, ' ')
    .replace(/\bin\s+[A-G](?:#|b)?\s*(minor|major|min|maj)\b/gi, ' ')
    .replace(/\bat\s+\d{2,3}\s*bpm\b/gi, ' ')
    .replace(/\b\d{2,3}\s*bpm\b/gi, ' ')
    .replace(/\b(lyria|generate instrument)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 3) {
    return cleaned;
  }
  return GENERATE_INSTRUMENT_SPECS[instrument].displayName.toLowerCase();
}

export function buildIsolatedLyriaPrompt(input: {
  instrument: GenerateInstrumentId;
  stylePrompt: string;
  key: string;
  bpm: number;
  bars: number;
  monophonic: boolean;
  requestedBpm?: number;
  requestedKey?: string;
}): string {
  const spec = GENERATE_INSTRUMENT_SPECS[input.instrument];
  const durationSec = exactBarsDurationSec(input.bars, input.bpm);
  const durationLabel = durationSec.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  const voicing = input.monophonic
    ? spec.pitchPick === 'lowest'
      ? 'Strictly monophonic. One note at a time. No chords, no doubles.'
      : 'Strictly monophonic lead. One note at a time. No chords, no stacked voices.'
    : spec.id === 'analog_synth_pad'
      ? 'Sustained harmonic pad. Slow chords are allowed. No drums, no vocals, no other instruments.'
      : 'Piano may be harmonic/polyphonic. Keep the part isolated.';
  const requested: string[] = [];
  if (input.requestedKey && input.requestedKey !== input.key) {
    requested.push(`User-requested key: ${input.requestedKey}.`);
  }
  if (
    typeof input.requestedBpm === 'number'
    && Number.isFinite(input.requestedBpm)
    && input.requestedBpm !== input.bpm
  ) {
    requested.push(
      `User-requested feel: ${input.requestedBpm} BPM. Keep the rendered length exactly ${durationLabel} seconds at ${input.bpm} BPM.`
    );
  }
  return [
    'Isolated single-instrument studio performance only.',
    'No drums, no percussion, no vocals, no lyrics, no choir, no other instruments, no full mix, no soundscape bed.',
    `Instrument: ${spec.displayName}.`,
    `Musical style: ${input.stylePrompt}.`,
    `Key: ${input.key}.`,
    `Tempo: exactly ${input.bpm} BPM.`,
    `Length: exactly ${input.bars} bars of 4/4 (${durationLabel} seconds). Begin on beat 1 of bar 1. End cleanly on the downbeat after bar ${input.bars} with no extra tail.`,
    ...requested,
    voicing,
    'Dry, close-mic, production-ready. Do not add count-in, applause, or silence padding beyond the last bar.'
  ].join(' ');
}

export function normalizeGenerateInstrumentAction(
  parameters: Record<string, unknown>,
  prompt: string,
  project: MusicProject,
  options?: { playheadBars0?: number }
): NormalizedGenerateInstrumentAction {
  const detected = detectGenerateInstrumentId(prompt);
  const parameterInstrument = isGenerateInstrumentId(parameters.instrument)
    ? parameters.instrument
    : null;
  const instrument = detected ?? parameterInstrument ?? 'electric_bass';
  const spec = GENERATE_INSTRUMENT_SPECS[instrument];
  const promptBpm = typeof parameters.bpm === 'number' && Number.isFinite(parameters.bpm)
    ? parameters.bpm
    : extractBpmFromGeneratePrompt(prompt);
  const promptKey = typeof parameters.key === 'string' && parameters.key.trim().length > 0
    ? parameters.key.trim()
    : extractKeyFromText(prompt);
  const promptBars = extractBarsFromText(prompt);
  const bars = promptBars ?? (
    typeof parameters.bars === 'number' && Number.isFinite(parameters.bars)
      ? Math.max(1, Math.round(parameters.bars))
      : 8
  );
  const empty = project.tracks.length === 0;
  const bpm = empty
    ? (promptBpm ?? project.bpm)
    : project.bpm;
  const key = empty
    ? (promptKey ?? project.key)
    : project.key;
  const monophonic = typeof parameters.monophonic === 'boolean'
    ? parameters.monophonic
    : spec.defaultMonophonic;
  const stylePrompt = typeof parameters.prompt === 'string' && parameters.prompt.trim().length > 0
    ? parameters.prompt.trim()
    : extractStylePrompt(prompt, instrument);
  const sectionId = typeof parameters.sectionId === 'string' && parameters.sectionId.trim().length > 0
    ? parameters.sectionId.trim()
    : undefined;
  const requestedTrackId = typeof parameters.trackId === 'string' && parameters.trackId.trim().length > 0
    ? parameters.trackId.trim()
    : undefined;
  const requestedTrack = requestedTrackId
    ? project.tracks.find((track) => track.id === requestedTrackId)
    : undefined;
  const trackId = requestedTrack && requestedTrack.type !== spec.trackType
    ? undefined
    : requestedTrackId;
  const section = sectionId ? findSectionById(project, sectionId) : undefined;
  const startBar = section
    ? section.startBar
    : typeof parameters.startBar === 'number' && Number.isFinite(parameters.startBar)
      ? Math.max(1, Math.round(parameters.startBar))
      : playheadToStartBar(options?.playheadBars0 ?? 0);

  return {
    provider: 'lyria',
    instrument,
    prompt: stylePrompt,
    key,
    bpm,
    bars,
    ...(sectionId ? { sectionId } : {}),
    ...(trackId ? { trackId } : {}),
    monophonic,
    outputMode: 'midi',
    startBar,
    applyProjectBpmKey: empty && (promptBpm != null || promptKey != null),
    ...(promptBpm != null ? { requestedBpm: promptBpm } : {}),
    ...(promptKey != null ? { requestedKey: promptKey } : {})
  };
}

export function toGenerateInstrumentMusicAction(
  normalized: NormalizedGenerateInstrumentAction
): MusicAction {
  return {
    type: 'generate_instrument',
    parameters: {
      provider: normalized.provider,
      instrument: normalized.instrument,
      prompt: normalized.prompt,
      key: normalized.key,
      bpm: normalized.bpm,
      bars: normalized.bars,
      monophonic: normalized.monophonic,
      outputMode: normalized.outputMode,
      startBar: normalized.startBar,
      ...(normalized.sectionId ? { sectionId: normalized.sectionId } : {}),
      ...(normalized.trackId ? { trackId: normalized.trackId } : {})
    },
    reasoning: `Generate an editable ${GENERATE_INSTRUMENT_SPECS[normalized.instrument].displayName} MIDI part.`
  };
}

export function coerceGenerateInstrumentResponse(
  prompt: string,
  project: MusicProject,
  response: { actions: MusicAction[]; explanation: string; changes?: string[]; affectedTracks?: string[]; affectedBars?: number[] },
  options?: { playheadBars0?: number }
): { actions: MusicAction[]; explanation: string; changes?: string[]; affectedTracks?: string[]; affectedBars?: number[] } {
  if (!isGenerateInstrumentPrompt(prompt)) {
    return response;
  }
  const existing = response.actions.find((action) => action.type === 'generate_instrument');
  const normalized = normalizeGenerateInstrumentAction(
    (existing?.parameters ?? {}) as Record<string, unknown>,
    prompt,
    project,
    options
  );
  const action = toGenerateInstrumentMusicAction(normalized);
  const start = normalized.startBar;
  const bars = Array.from({ length: normalized.bars }, (_, index) => start + index);
  return {
    ...response,
    actions: [action],
    explanation: response.explanation.trim().length > 0
      ? response.explanation
      : `Generating an isolated ${GENERATE_INSTRUMENT_SPECS[normalized.instrument].displayName} clip.`,
    changes: response.changes && response.changes.length > 0
      ? response.changes
      : [`${normalized.bars}-bar ${GENERATE_INSTRUMENT_SPECS[normalized.instrument].displayName} at ${normalized.bpm} BPM`],
    affectedTracks: [GENERATE_INSTRUMENT_SPECS[normalized.instrument].displayName],
    affectedBars: bars
  };
}

export function collapseMonophonicNotes(
  notes: MidiNoteEvent[],
  pick: 'lowest' | 'highest'
): MidiNoteEvent[] {
  if (notes.length === 0) {
    return notes;
  }
  const ordered = [...notes].sort((left, right) => left.startTick - right.startTick || left.pitch - right.pitch);
  const kept: MidiNoteEvent[] = [];
  for (const note of ordered) {
    const overlap = kept.findIndex((existing) => {
      const existingEnd = existing.startTick + existing.durationTicks;
      const noteEnd = note.startTick + note.durationTicks;
      return note.startTick < existingEnd && existing.startTick < noteEnd;
    });
    if (overlap < 0) {
      kept.push(note);
      continue;
    }
    const current = kept[overlap]!;
    const preferIncoming = pick === 'lowest' ? note.pitch < current.pitch : note.pitch > current.pitch;
    if (preferIncoming) {
      kept[overlap] = note;
    }
  }
  return kept.sort((left, right) => left.startTick - right.startTick || left.pitch - right.pitch);
}

export function transcriptionNotesToMidiEvents(
  notes: TranscriptionNote[],
  bpm: number,
  durationSec: number,
  options?: { monophonic?: boolean; pitchPick?: 'lowest' | 'highest'; bars?: number }
): MidiNoteEvent[] {
  const maxTick = typeof options?.bars === 'number' && options.bars > 0
    ? barsToTicks(options.bars)
    : secondsToTicks(durationSec, bpm);
  const converted: MidiNoteEvent[] = [];
  notes.forEach((note, index) => {
    const pitch = Math.round(typeof note.midi === 'number' ? note.midi : note.pitch ?? -1);
    if (pitch < 0 || pitch > 127) {
      return;
    }
    if (!Number.isFinite(note.time) || note.time >= durationSec) {
      return;
    }
    const startTick = Math.max(0, secondsToTicks(Math.max(0, note.time), bpm));
    if (startTick >= maxTick) {
      return;
    }
    const rawEnd = Math.max(note.time, note.time + Math.max(0.02, note.duration));
    const endTick = Math.min(maxTick, secondsToTicks(Math.min(durationSec, rawEnd), bpm));
    const durationTicks = Math.max(1, endTick - startTick);
    const velocityRaw = note.velocity ?? 0.8;
    const velocity = velocityRaw > 0 && velocityRaw <= 1
      ? Math.max(1, Math.min(127, Math.round(velocityRaw * 127)))
      : Math.max(1, Math.min(127, Math.round(velocityRaw)));
    converted.push({
      id: `gi${index.toString(36)}${pitch.toString(16)}`.slice(0, 16),
      pitch,
      startTick,
      durationTicks,
      velocity,
      channel: 0
    });
  });
  converted.sort((left, right) => left.startTick - right.startTick || left.pitch - right.pitch);
  if (options?.monophonic) {
    return collapseMonophonicNotes(converted, options.pitchPick ?? 'lowest');
  }
  return converted;
}

function nextUniqueName(project: MusicProject, name: string): string {
  const taken = new Set(project.tracks.map((track) => track.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) {
    return name;
  }
  let index = 2;
  while (taken.has(`${name} ${index}`.toLowerCase())) {
    index += 1;
  }
  return `${name} ${index}`;
}

function sectionForBar(project: MusicProject, startBar: number): { id: string; type: ArrangementSection } {
  const match = findSectionAtBar(project, startBar);
  return {
    id: match?.id ?? 'section-freeform',
    type: match?.type ?? 'verse'
  };
}

function projectHasTimelineClips(project: MusicProject): boolean {
  return project.tracks.some((track) => getTrackClips(track).length > 0);
}

/**
 * An empty template's arrangement is not musical content. When the generated
 * section is the only material in the project, it is the playback boundary.
 * Projects that already contain clips keep their longer arrangement.
 */
function boundEmptyProjectToGeneratedSection(
  project: MusicProject,
  startBar: number,
  bars: number
): MusicProject {
  const start = Math.max(1, Math.round(startBar));
  const length = Math.max(1, Math.round(bars));
  const section = findSectionAtBar(project, start) ?? project.arrangement[0];
  return {
    ...project,
    arrangement: [{
      id: section?.id ?? 'section-1-verse',
      type: section?.type ?? 'verse',
      startBar: start,
      length
    }],
    durationBars: start + length - 1
  };
}

function ensureProjectSpan(project: MusicProject, startBar: number, bars: number): MusicProject {
  const endBar = startBar + bars;
  const currentEnd = getProjectLength(project);
  if (endBar <= currentEnd) {
    return {
      ...project,
      durationBars: Math.max(project.durationBars ?? currentEnd, endBar - 1)
    };
  }
  const arrangement = [...project.arrangement];
  const last = arrangement[arrangement.length - 1];
  if (last) {
    arrangement[arrangement.length - 1] = {
      ...last,
      length: last.length + (endBar - currentEnd)
    };
  } else {
    arrangement.push({
      id: 'section-1-verse',
      type: 'verse',
      startBar: 1,
      length: Math.max(bars, endBar - 1)
    });
  }
  return {
    ...project,
    arrangement,
    durationBars: Math.max(project.durationBars ?? 0, endBar - 1)
  };
}

function createInstrumentTrack(
  project: MusicProject,
  type: TrackType,
  name: string,
  muted: boolean,
  instrumentId?: InstrumentId
): Track {
  const display = nextUniqueName(project, name);
  const base: Track = {
    id: crypto.randomUUID(),
    name: display,
    type,
    clips: [],
    color: TRACK_COLORS[type] ?? TRACK_COLORS.other,
    volume: type === 'audio' ? -6 : type === 'bass' ? -4 : -6,
    pan: 0,
    muted,
    solo: false,
    userCreated: true,
    midiData: {
      clips: [],
      template: 'lofi',
      noteDensity: 0.5,
      intensity: 0.7,
      registerHint: 'mid',
      mood: 'chill'
    }
  };
  if (type === 'audio') {
    return base;
  }
  return applyTrackInstrumentSelection(base, instrumentId ?? defaultInstrumentForTrackType(type));
}

function appendInstrumentGenerationMeta(
  project: MusicProject,
  record: Record<string, JsonValue>
): MusicProject {
  const existing = project.metadata.instrumentGenerations;
  const list = Array.isArray(existing) ? [...existing] : [];
  list.push(record);
  return {
    ...project,
    metadata: {
      ...project.metadata,
      instrumentGenerations: list
    }
  };
}

export function insertGeneratedInstrumentClips(
  project: MusicProject,
  input: InsertGeneratedInstrumentInput
): InsertGeneratedInstrumentResult {
  if (input.midiFailed || input.notes.length === 0) {
    return { project, midiInserted: false };
  }

  const spec = GENERATE_INSTRUMENT_SPECS[input.action.instrument];
  let next = projectHasTimelineClips(project)
    ? ensureProjectSpan(project, input.action.startBar, input.action.bars)
    : boundEmptyProjectToGeneratedSection(project, input.action.startBar, input.action.bars);
  if (input.action.applyProjectBpmKey) {
    next = {
      ...next,
      bpm: input.action.bpm,
      key: input.action.key
    };
  }

  const section = sectionForBar(next, input.action.startBar);
  const existing = input.action.trackId
    ? next.tracks.find((track) => track.id === input.action.trackId)
    : undefined;
  const reuseExisting = Boolean(existing && existing.type !== 'audio' && existing.type === spec.trackType);
  const midiTrack = reuseExisting
    ? existing!
    : createInstrumentTrack(next, spec.trackType, spec.displayName, false, spec.instrumentId);
  if (!reuseExisting) {
    next = { ...next, tracks: [...next.tracks, midiTrack] };
  }
  const midiClip = syncClipFields({
    id: crypto.randomUUID(),
    trackId: midiTrack.id,
    sectionId: section.id,
    section: section.type,
    startBar: input.action.startBar,
    length: input.action.bars,
    pattern: 'lyria-midi',
    name: spec.displayName,
    notes: input.notes,
    kind: 'midi' as const,
    muted: false,
    generationGroupId: input.generationGroupId,
    generationRole: 'lyria_midi' as const,
    generatedFromAudio: true,
    ...(input.transcriptionProvider ? { transcriptionProvider: input.transcriptionProvider } : {}),
    updatedAt: new Date().toISOString()
  });
  const previous = reuseExisting
    ? (existing!.midiData?.clips ?? existing!.clips ?? [])
    : [];
  next = {
    ...next,
    tracks: next.tracks.map((track) => (
      track.id === midiTrack.id
        ? setTrackClips({ ...track, muted: false }, [...previous, midiClip])
        : track
    ))
  };

  next = appendInstrumentGenerationMeta(next, {
    id: input.generationGroupId,
    provider: 'lyria',
    instrument: input.action.instrument,
    prompt: input.action.prompt,
    key: input.action.key,
    bpm: input.action.bpm,
    bars: input.action.bars,
    startBar: input.action.startBar,
    audioAssetPath: input.audioFilePath,
    midiTrackId: midiTrack.id,
    midiClipId: midiClip.id,
    midiFailed: false,
    alignedDurationSec: input.alignedDurationSec,
    ...(typeof input.originalDurationSec === 'number' ? { originalDurationSec: input.originalDurationSec } : {}),
    ...(input.transcriptionProvider ? { transcriptionProvider: input.transcriptionProvider } : {}),
    ...(input.transcriptionJobId ? { transcriptionJobId: input.transcriptionJobId } : {}),
    ...(input.midiSkipReason ? { midiSkipReason: input.midiSkipReason } : {}),
    ...(input.timingApplied ? { timingApplied: input.timingApplied } : {}),
    ...(typeof input.tempoBpm === 'number' ? { tempoBpm: input.tempoBpm } : {}),
    ...(input.generationChildId ? { generationChildId: input.generationChildId } : {}),
    createdAt: new Date().toISOString()
  });

  return {
    project: next,
    midiInserted: true,
    midiTrackId: midiTrack.id,
    midiClipId: midiClip.id
  };
}

export interface FullArrangementMidiPart {
  detectedInstrument: string;
  trackType: TrackType;
  instrumentId: InstrumentId;
  displayName: string;
  notes: MidiNoteEvent[];
}

/**
 * Arrangement notes are ticks from the generated section start. The clip should
 * cover only the sounding notes; ticks are rebased so timeline positions stay put.
 */
export function tightArrangementClipBounds(
  notes: readonly MidiNoteEvent[],
  arrangementStartBar: number,
  beatsPerBar: number
): { startBar: number; length: number; notes: MidiNoteEvent[] } | null {
  const playable = notes.filter((note) => (
    Number.isFinite(note.startTick)
    && Number.isFinite(note.durationTicks)
    && note.durationTicks > 0
  ));
  if (playable.length === 0) {
    return null;
  }
  const ticksPerBar = Math.max(1, beatsPerBar) * PPQ;
  let minStart = playable[0]!.startTick;
  let maxEnd = playable[0]!.startTick + playable[0]!.durationTicks;
  for (const note of playable) {
    minStart = Math.min(minStart, note.startTick);
    maxEnd = Math.max(maxEnd, note.startTick + note.durationTicks);
  }
  const spanTicks = Math.max(1, maxEnd - minStart);
  return {
    startBar: arrangementStartBar + minStart / ticksPerBar,
    length: spanTicks / ticksPerBar,
    notes: playable.map((note) => ({
      ...note,
      startTick: note.startTick - minStart
    }))
  };
}

export function insertFullArrangementMidi(
  project: MusicProject,
  input: {
    parts: FullArrangementMidiPart[];
    prompt: string;
    bars: number;
    bpm: number;
    key: string;
    startBar: number;
    applyProjectBpmKey: boolean;
    generationGroupId: string;
    audioFilePath: string;
    alignedDurationSec: number;
    originalDurationSec?: number;
    transcriptionProvider?: 'mirelo';
    transcriptionJobId?: string;
    transcriptionChunks?: Array<{ startSec: number; endSec: number }>;
  }
): { project: MusicProject; committed: boolean; trackIds: string[]; clipIds: string[] } {
  const beatsPerBar = beatsPerBarFromTimeSignature(project.timeSignature);
  const placed = input.parts.flatMap((part) => {
    const bounds = tightArrangementClipBounds(part.notes, input.startBar, beatsPerBar);
    return bounds ? [{ part, bounds }] : [];
  });
  if (placed.length === 0) {
    return { project, committed: false, trackIds: [], clipIds: [] };
  }

  let next = project;
  const trackIds: string[] = [];
  const clipIds: string[] = [];
  const recorded: Array<Record<string, JsonValue>> = [];
  placed.forEach(({ part, bounds }, index) => {
    next = projectHasTimelineClips(next)
      ? ensureProjectSpan(next, input.startBar, input.bars)
      : boundEmptyProjectToGeneratedSection(next, input.startBar, input.bars);
    if (index === 0 && input.applyProjectBpmKey) {
      next = { ...next, bpm: input.bpm, key: input.key };
    }
    const section = sectionForBar(next, bounds.startBar);
    const midiTrack = createInstrumentTrack(next, part.trackType, part.displayName, false, part.instrumentId);
    const midiClip = syncClipFields({
      id: crypto.randomUUID(),
      trackId: midiTrack.id,
      sectionId: section.id,
      section: section.type,
      startBar: bounds.startBar,
      length: bounds.length,
      pattern: 'lyria-midi',
      name: part.displayName,
      notes: bounds.notes,
      kind: 'midi' as const,
      muted: false,
      generationGroupId: input.generationGroupId,
      generationRole: 'lyria_midi' as const,
      generatedFromAudio: true,
      ...(input.transcriptionProvider ? { transcriptionProvider: input.transcriptionProvider } : {}),
      updatedAt: new Date().toISOString()
    });
    next = {
      ...next,
      tracks: [
        ...next.tracks,
        setTrackClips({ ...midiTrack, muted: false }, [midiClip])
      ]
    };
    trackIds.push(midiTrack.id);
    clipIds.push(midiClip.id);
    recorded.push({
      detectedInstrument: part.detectedInstrument,
      trackType: part.trackType,
      instrumentId: part.instrumentId,
      displayName: part.displayName,
      midiTrackId: midiTrack.id,
      midiClipId: midiClip.id
    });
  });

  next = appendInstrumentGenerationMeta(next, {
    id: input.generationGroupId,
    provider: 'lyria',
    mode: 'full_arrangement',
    prompt: input.prompt,
    key: input.key,
    bpm: input.bpm,
    bars: input.bars,
    startBar: input.startBar,
    audioAssetPath: input.audioFilePath,
    midiTrackIds: trackIds,
    midiClipIds: clipIds,
    parts: recorded,
    midiFailed: false,
    alignedDurationSec: input.alignedDurationSec,
    ...(typeof input.originalDurationSec === 'number' ? { originalDurationSec: input.originalDurationSec } : {}),
    ...(input.transcriptionProvider ? { transcriptionProvider: input.transcriptionProvider } : {}),
    ...(input.transcriptionJobId ? { transcriptionJobId: input.transcriptionJobId } : {}),
    ...(input.transcriptionChunks ? { transcriptionChunks: input.transcriptionChunks } : {}),
    createdAt: new Date().toISOString()
  });

  return { project: next, committed: true, trackIds, clipIds };
}

export function insertGeneratedAudioClip(
  project: MusicProject,
  input: {
    prompt: string;
    bars: number;
    bpm: number;
    key: string;
    startBar: number;
    applyProjectBpmKey: boolean;
    generationGroupId: string;
    audioFilePath: string;
    alignedDurationSec: number;
    originalDurationSec?: number;
    generationMode: 'wav' | 'instrument_only' | 'instrument_vocals';
    trackName: string;
  }
): { project: MusicProject; committed: boolean; trackId?: string; clipId?: string } {
  if (!input.audioFilePath || input.bars < 1) {
    return { project, committed: false };
  }
  let next = projectHasTimelineClips(project)
    ? ensureProjectSpan(project, input.startBar, input.bars)
    : boundEmptyProjectToGeneratedSection(project, input.startBar, input.bars);
  if (input.applyProjectBpmKey) {
    next = { ...next, bpm: input.bpm, key: input.key };
  }
  const section = sectionForBar(next, input.startBar);
  const audioTrack = createInstrumentTrack(next, 'audio', input.trackName, false);
  const clipId = crypto.randomUUID();
  const audioClip = syncClipFields({
    id: clipId,
    trackId: audioTrack.id,
    sectionId: section.id,
    section: section.type,
    startBar: input.startBar,
    length: input.bars,
    pattern: 'lyria-audio',
    name: input.trackName,
    notes: [],
    kind: 'audio' as const,
    audioSource: input.audioFilePath,
    audioOffsetSec: 0,
    audioDurationSec: input.alignedDurationSec,
    muted: false,
    generationGroupId: input.generationGroupId,
    generationRole: 'lyria_audio' as const,
    updatedAt: new Date().toISOString()
  });
  next = {
    ...next,
    tracks: [
      ...next.tracks,
      setTrackClips({ ...audioTrack, muted: false }, [audioClip])
    ]
  };
  next = appendInstrumentGenerationMeta(next, {
    id: input.generationGroupId,
    provider: 'lyria',
    mode: input.generationMode,
    prompt: input.prompt,
    key: input.key,
    bpm: input.bpm,
    bars: input.bars,
    startBar: input.startBar,
    audioAssetPath: input.audioFilePath,
    midiTrackIds: [],
    midiClipIds: [clipId],
    parts: [],
    midiFailed: false,
    alignedDurationSec: input.alignedDurationSec,
    ...(typeof input.originalDurationSec === 'number' ? { originalDurationSec: input.originalDurationSec } : {}),
    createdAt: new Date().toISOString()
  });
  return { project: next, committed: true, trackId: audioTrack.id, clipId };
}

export const GENERATED_STEM_TRACKS = [
  { key: 'drums', name: 'Drums', type: 'drums' },
  { key: 'bass', name: 'Bass', type: 'bass' },
  { key: 'piano', name: 'Piano', type: 'piano' },
  { key: 'guitar', name: 'Guitar', type: 'guitar' },
  { key: 'other', name: 'Other', type: 'other' },
  { key: 'vocals', name: 'Vocals', type: 'vocals' }
] as const satisfies ReadonlyArray<{ key: keyof GeneratedStemSet; name: string; type: TrackType }>;

export function insertGeneratedStemTracks(
  project: MusicProject,
  input: {
    prompt: string;
    bars: number;
    bpm: number;
    key: string;
    startBar: number;
    applyProjectBpmKey: boolean;
    generationGroupId: string;
    sourceWavPath: string;
    stems: GeneratedStemSet;
  }
): { project: MusicProject; committed: boolean; trackIds: string[]; clipIds: string[] } {
  if (!input.sourceWavPath || input.bars < 1) {
    return { project, committed: false, trackIds: [], clipIds: [] };
  }
  for (const spec of GENERATED_STEM_TRACKS) {
    const stem = input.stems[spec.key];
    if (!stem?.filePath || !(stem.durationSec > 0) || !Number.isFinite(stem.durationSec)) {
      return { project, committed: false, trackIds: [], clipIds: [] };
    }
  }

  let next = projectHasTimelineClips(project)
    ? ensureProjectSpan(project, input.startBar, input.bars)
    : boundEmptyProjectToGeneratedSection(project, input.startBar, input.bars);
  if (input.applyProjectBpmKey) {
    next = { ...next, bpm: input.bpm, key: input.key };
  }

  const section = sectionForBar(next, input.startBar);
  const trackIds: string[] = [];
  const clipIds: string[] = [];
  for (const spec of GENERATED_STEM_TRACKS) {
    const stem = input.stems[spec.key];
    const audioTrack = createInstrumentTrack(next, spec.type, spec.name, false);
    const clipId = crypto.randomUUID();
    const audioClip = syncClipFields({
      id: clipId,
      trackId: audioTrack.id,
      sectionId: section.id,
      section: section.type,
      startBar: input.startBar,
      length: input.bars,
      pattern: 'lyria-stem',
      name: spec.name,
      notes: [],
      kind: 'audio' as const,
      audioSource: stem.filePath,
      audioOffsetSec: 0,
      audioDurationSec: stem.durationSec,
      muted: false,
      generationGroupId: input.generationGroupId,
      generationRole: 'lyria_stem' as const,
      updatedAt: new Date().toISOString()
    });
    next = {
      ...next,
      tracks: [...next.tracks, setTrackClips({ ...audioTrack, muted: false }, [audioClip])]
    };
    trackIds.push(audioTrack.id);
    clipIds.push(clipId);
  }

  next = appendInstrumentGenerationMeta(next, {
    id: input.generationGroupId,
    provider: 'lyria',
    mode: 'stems',
    prompt: input.prompt,
    key: input.key,
    bpm: input.bpm,
    bars: input.bars,
    startBar: input.startBar,
    audioAssetPath: input.sourceWavPath,
    midiTrackIds: trackIds,
    midiClipIds: clipIds,
    parts: [],
    midiFailed: false,
    alignedDurationSec: Math.max(...GENERATED_STEM_TRACKS.map((spec) => input.stems[spec.key].durationSec)),
    createdAt: new Date().toISOString()
  });

  return { project: next, committed: true, trackIds, clipIds };
}

export function toGenerateInstrumentRequest(
  action: NormalizedGenerateInstrumentAction,
  isolatedPrompt: string,
  generationGroupId: string,
  options?: { projectFilePath?: string; timeSignature?: string }
): GenerateInstrumentRequest {
  const beatsPerBar = beatsPerBarFromTimeSignature(options?.timeSignature);
  return {
    prompt: action.prompt,
    isolatedPrompt,
    instrument: action.instrument,
    key: action.key,
    bpm: action.bpm,
    bars: action.bars,
    monophonic: action.monophonic,
    generationGroupId,
    ...(options?.projectFilePath ? { projectFilePath: options.projectFilePath } : {}),
    ...(beatsPerBar !== BEATS_PER_BAR ? { beatsPerBar } : {})
  };
}

export const LYRIA_MIDI_FAIL_MESSAGE =
  "I generated the part, but couldn't convert it into editable MIDI. Try generating it again.";

export const TRANSCRIPTION_CAP_MESSAGE = LYRIA_MIDI_FAIL_MESSAGE;

export function midiExtractionFailMessage(_reason?: MidiSkipReason | string): string {
  return LYRIA_MIDI_FAIL_MESSAGE;
}
