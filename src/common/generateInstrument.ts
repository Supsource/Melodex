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





const INSTRUMENT_DETECTORS: ReadonlyArray<{ id: GenerateInstrumentId; pattern: RegExp }> = [
  { id: 'sitar', pattern: /\bsitars?\b/i },
  { id: 'pluck', pattern: /\bplucks?\b/i },
  { id: 'synth_lead', pattern: /\b(?:synth leads?|lead lines?|lead synths?|lead melodies|lead riffs?)\b/i },
  { id: 'piano', pattern: /\bpianos?\b/i },
  { id: 'electric_bass', pattern: /\b(?:basslines?|bass lines?|sub[- ]?basses|sub[- ]?bass|electric basses|electric bass|basses|bass)\b/i }
];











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


function sectionForBar(project: MusicProject, startBar: number): { id: string; type: ArrangementSection } {
  const match = findSectionAtBar(project, startBar);
  return {
    id: match?.id ?? 'section-freeform',
    type: match?.type ?? 'verse'
  };
}







export interface FullArrangementMidiPart {
  detectedInstrument: string;
  trackType: TrackType;
  instrumentId: InstrumentId;
  displayName: string;
  notes: MidiNoteEvent[];
}




export const GENERATED_STEM_TRACKS = [
  { key: 'drums', name: 'Drums', type: 'drums' },
  { key: 'bass', name: 'Bass', type: 'bass' },
  { key: 'piano', name: 'Piano', type: 'piano' },
  { key: 'guitar', name: 'Guitar', type: 'guitar' },
  { key: 'other', name: 'Other', type: 'other' },
  { key: 'vocals', name: 'Vocals', type: 'vocals' }
] as const satisfies ReadonlyArray<{ key: keyof GeneratedStemSet; name: string; type: TrackType }>;



export const LYRIA_MIDI_FAIL_MESSAGE =
  "I generated the part, but couldn't convert it into editable MIDI. Try generating it again.";

export const TRANSCRIPTION_CAP_MESSAGE = LYRIA_MIDI_FAIL_MESSAGE;

