import { defaultInstrumentForTrackType } from './audio';
import type { InstrumentId } from '../audio/instruments/instrumentRegistry';
import {
  beatsPerBarFromTimeSignature,
  exactBarsDurationSec,
  extractBarsFromText,
  extractBpmFromGeneratePrompt,
  extractKeyFromText,
  GENERATE_INSTRUMENT_SPECS,
  isGenerateInstrumentPrompt,
  transcriptionNotesToMidiEvents,
  timedNotesToTranscriptionNotes,
  type TimedTranscriptionNote
} from './generateInstrument';
import { requestedInstrumentParts } from './generateInstrumentGroup';
import type { GenerateInstrumentId, GenerateInstrumentRequest, MidiNoteEvent, MusicProject, TrackType } from './types';

const GENERATE_VERB = /\b(generate|create|make|compose|produce|build|sketch|give)\b/i;
const PIECE_NOUN = /\b(beat|song|music|arrangement|instrumental|soundtrack|groove|demo|project|track|piece|idea)\b/i;

export const INSTRUMENTAL_ONLY_CONSTRAINT =
  'Instrumental only. No vocals, no lyrics, no spoken words, no vocal chops.';

export interface FullArrangementPlan {
  mode: 'full_arrangement';
  lyriaCalls: 1;
  /** Set when the user asked for a bar count. Omitted lengths use the full Lyria source. */
  bars: number | null;
  /** Wall-clock cap when the user asked for minutes or seconds. */
  requestedDurationSec: number | null;
  useSourceDuration: boolean;
  bpm: number;
  key: string;
  startBar: number;
  applyProjectBpmKey: boolean;
  prompt: string;
  isolatedPrompt: string;
}

export interface MappedArrangementInstrument {
  detectedInstrument: string;
  trackType: TrackType;
  instrumentId: InstrumentId;
  displayName: string;
  monophonic: boolean;
  pitchPick: 'lowest' | 'highest';
}

interface ArrangementTarget {
  trackType: TrackType;
  instrumentId: InstrumentId;
  displayName: string;
  monophonic: boolean;
  pitchPick: 'lowest' | 'highest';
}

function fromSpec(id: GenerateInstrumentId): ArrangementTarget {
  const spec = GENERATE_INSTRUMENT_SPECS[id];
  return {
    trackType: spec.trackType,
    instrumentId: spec.instrumentId ?? defaultInstrumentForTrackType(spec.trackType),
    displayName: spec.displayName,
    monophonic: spec.defaultMonophonic,
    pitchPick: spec.pitchPick
  };
}

const ARRANGEMENT_INSTRUMENTS: Record<string, ArrangementTarget> = {
  electric_bass: fromSpec('electric_bass'),
  bass: fromSpec('electric_bass'),
  acoustic_bass: {
    trackType: 'bass',
    instrumentId: 'uprightBass',
    displayName: 'Acoustic Bass',
    monophonic: true,
    pitchPick: 'lowest'
  },
  acoustic_piano: fromSpec('piano'),
  piano: fromSpec('piano'),
  electric_piano: {
    trackType: 'electric_piano',
    instrumentId: 'rhodes',
    displayName: 'Electric Piano',
    monophonic: false,
    pitchPick: 'highest'
  },
  synth_pad: fromSpec('analog_synth_pad'),
  pad: fromSpec('analog_synth_pad'),
  pads: fromSpec('analog_synth_pad'),
  analog_synth_pad: fromSpec('analog_synth_pad'),
  synth_lead: fromSpec('synth_lead'),
  pluck: fromSpec('pluck'),
  sitar: fromSpec('sitar'),
  drums: {
    trackType: 'drums',
    instrumentId: defaultInstrumentForTrackType('drums'),
    displayName: 'Drums',
    monophonic: false,
    pitchPick: 'highest'
  },
  drum: {
    trackType: 'drums',
    instrumentId: defaultInstrumentForTrackType('drums'),
    displayName: 'Drums',
    monophonic: false,
    pitchPick: 'highest'
  },
  organ: {
    trackType: 'organ',
    instrumentId: 'organ',
    displayName: 'Organ',
    monophonic: false,
    pitchPick: 'highest'
  },
  acoustic_guitar: {
    trackType: 'acoustic_guitar',
    instrumentId: 'guitar_acoustic',
    displayName: 'Acoustic Guitar',
    monophonic: false,
    pitchPick: 'highest'
  },
  clean_electric_guitar: {
    trackType: 'electric_guitar',
    instrumentId: 'guitar_electric',
    displayName: 'Electric Guitar',
    monophonic: false,
    pitchPick: 'highest'
  },
  distorted_electric_guitar: {
    trackType: 'electric_guitar',
    instrumentId: 'guitar_electric',
    displayName: 'Electric Guitar',
    monophonic: false,
    pitchPick: 'highest'
  },
  violin: {
    trackType: 'violin',
    instrumentId: 'highStrings',
    displayName: 'Violin',
    monophonic: true,
    pitchPick: 'highest'
  },
  cello: {
    trackType: 'cello',
    instrumentId: 'lowStrings',
    displayName: 'Cello',
    monophonic: true,
    pitchPick: 'lowest'
  },
  string_ensemble: {
    trackType: 'strings',
    instrumentId: 'stringEnsemble',
    displayName: 'Strings',
    monophonic: false,
    pitchPick: 'highest'
  },
  synth_strings: {
    trackType: 'strings',
    instrumentId: 'stringEnsemble',
    displayName: 'Strings',
    monophonic: false,
    pitchPick: 'highest'
  }
};

function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replace(/-/g, '_');
}

export function isExplicitSingleInstrumentPrompt(prompt: string): boolean {
  const text = prompt.trim();
  if (!text || !GENERATE_VERB.test(text) || PIECE_NOUN.test(text)) {
    return false;
  }
  const parts = requestedInstrumentParts(text);
  if (parts.length > 1) {
    return false;
  }
  if (parts.length === 1) {
    return true;
  }
  return isGenerateInstrumentPrompt(text);
}

export function isFullArrangementPrompt(prompt: string): boolean {
  const text = prompt.trim();
  if (!text || isExplicitSingleInstrumentPrompt(text) || !GENERATE_VERB.test(text)) {
    return false;
  }
  return requestedInstrumentParts(text).length >= 2 || PIECE_NOUN.test(text);
}

export function extractRequestedDurationSec(prompt: string): number | null {
  const minutes = prompt.match(/\b(\d+(?:\.\d+)?)\s*-?\s*(?:minutes?|mins?)\b/i);
  if (minutes?.[1]) {
    const value = Number.parseFloat(minutes[1]);
    if (Number.isFinite(value) && value > 0 && value <= 15) {
      return value * 60;
    }
  }
  const seconds = prompt.match(/\b(\d+(?:\.\d+)?)\s*-?\s*(?:seconds?|secs?)\b/i);
  if (seconds?.[1]) {
    const value = Number.parseFloat(seconds[1]);
    if (Number.isFinite(value) && value > 0 && value <= 900) {
      return value;
    }
  }
  return null;
}

export function buildFullArrangementLyriaPrompt(
  userPrompt: string,
  musical?: { bpm?: number; key?: string }
): string {
  const request = userPrompt.trim().replace(/\s+/g, ' ');
  const lines = [request];
  if (typeof musical?.bpm === 'number' && Number.isFinite(musical.bpm) && !/\bbpm\b/i.test(request)) {
    lines.push(`${musical.bpm} BPM.`);
  }
  if (musical?.key && extractKeyFromText(request) == null) {
    lines.push(`${musical.key}.`);
  }
  lines.push(INSTRUMENTAL_ONLY_CONSTRAINT);
  return lines.filter((line) => line.trim().length > 0).join(' ');
}

export function planFullArrangement(
  prompt: string,
  project: Pick<MusicProject, 'bpm' | 'key' | 'tracks'>
): FullArrangementPlan | null {
  if (!isFullArrangementPrompt(prompt)) {
    return null;
  }
  const bars = extractBarsFromText(prompt);
  const requestedDurationSec = bars == null ? extractRequestedDurationSec(prompt) : null;
  const requestedBpm = extractBpmFromGeneratePrompt(prompt);
  const requestedKey = extractKeyFromText(prompt);
  const empty = project.tracks.length === 0;
  return {
    mode: 'full_arrangement',
    lyriaCalls: 1,
    bars,
    requestedDurationSec,
    useSourceDuration: bars == null && requestedDurationSec == null,
    bpm: requestedBpm ?? project.bpm,
    key: requestedKey ?? project.key,
    startBar: 1,
    applyProjectBpmKey: empty && (requestedBpm != null || requestedKey != null),
    prompt: prompt.trim(),
    isolatedPrompt: buildFullArrangementLyriaPrompt(prompt, {
      bpm: requestedBpm ?? project.bpm,
      key: requestedKey ?? project.key
    })
  };
}

export function mapDetectedArrangementInstrument(label: string): MappedArrangementInstrument | null {
  const key = normalizeLabel(label);
  if (!key || key === 'unknown' || key === 'other' || key === 'voice' || key.includes('vocal')) {
    return null;
  }
  const target = ARRANGEMENT_INSTRUMENTS[key];
  if (!target) {
    return null;
  }
  return { detectedInstrument: key, ...target };
}

export function mergeArrangementTracks<T extends { instrumentId: string; notes: MidiNoteEvent[] }>(parts: T[]): T[] {
  const merged = new Map<string, T>();
  for (const part of parts) {
    const existing = merged.get(part.instrumentId);
    if (!existing) {
      merged.set(part.instrumentId, { ...part, notes: [...part.notes] });
      continue;
    }
    existing.notes.push(...part.notes);
  }
  return [...merged.values()];
}

export function arrangementPartToMidi(input: {
  detectedInstrument: string;
  notes: TimedTranscriptionNote[];
  bpm: number;
  bars: number;
}): { mapped: MappedArrangementInstrument; notes: MidiNoteEvent[] } | null {
  const mapped = mapDetectedArrangementInstrument(input.detectedInstrument);
  if (!mapped) {
    return null;
  }
  const durationSec = exactBarsDurationSec(input.bars, input.bpm);
  const notes = transcriptionNotesToMidiEvents(
    timedNotesToTranscriptionNotes(input.notes),
    input.bpm,
    durationSec,
    { bars: input.bars }
  );
  if (notes.length === 0) {
    return null;
  }
  return { mapped, notes };
}

export interface ArrangementFidelityInstrument {
  instrument: string;
  rawMireloNotes: number;
  stitchedNotes: number;
  midiNotes: number;
  removedDuringStitch: number;
  removedDuringConversion: number;
  velocityMin: number | null;
  velocityMean: number | null;
  velocityMax: number | null;
}

export interface ArrangementFidelityReport {
  timingRequested: 'performance';
  timingApplied: string;
  removedDuringStitch: number;
  removedDuringConversion: number;
  instruments: ArrangementFidelityInstrument[];
}

function velocitySummary(values: readonly number[]): {
  velocityMin: number | null;
  velocityMean: number | null;
  velocityMax: number | null;
} {
  if (values.length === 0) {
    return { velocityMin: null, velocityMean: null, velocityMax: null };
  }
  let min = values[0]!;
  let max = values[0]!;
  let sum = 0;
  for (const value of values) {
    min = Math.min(min, value);
    max = Math.max(max, value);
    sum += value;
  }
  return {
    velocityMin: min,
    velocityMean: Math.round((sum / values.length) * 10) / 10,
    velocityMax: max
  };
}

export function buildArrangementMidi(input: {
  parts: ReadonlyArray<{ instrument: string; notes: TimedTranscriptionNote[] }>;
  bpm: number;
  bars: number;
  timingApplied?: string;
  stitch?: {
    removedDuringStitch: number;
    instruments: ReadonlyArray<{ instrument: string; rawNotes: number; stitchedNotes: number }>;
  };
}): {
  parts: Array<{
    detectedInstrument: string;
    trackType: TrackType;
    instrumentId: InstrumentId;
    displayName: string;
    notes: MidiNoteEvent[];
  }>;
  fidelity: ArrangementFidelityReport;
} {
  const stitchByInstrument = new Map(
    (input.stitch?.instruments ?? []).map((instrument) => [instrument.instrument, instrument])
  );
  const playable: Array<{
    detectedInstrument: string;
    trackType: TrackType;
    instrumentId: InstrumentId;
    displayName: string;
    notes: MidiNoteEvent[];
  }> = [];
  const instruments: ArrangementFidelityInstrument[] = [];
  for (const part of input.parts) {
    const stitch = stitchByInstrument.get(part.instrument);
    const rawMireloNotes = stitch?.rawNotes ?? part.notes.length;
    const stitchedNotes = stitch?.stitchedNotes ?? part.notes.length;
    const converted = arrangementPartToMidi({
      detectedInstrument: part.instrument,
      notes: part.notes,
      bpm: input.bpm,
      bars: input.bars
    });
    const midiNotes = converted?.notes.length ?? 0;
    instruments.push({
      instrument: converted?.mapped.displayName ?? part.instrument,
      rawMireloNotes,
      stitchedNotes,
      midiNotes,
      removedDuringStitch: rawMireloNotes - stitchedNotes,
      removedDuringConversion: stitchedNotes - midiNotes,
      ...velocitySummary(converted?.notes.map((note) => note.velocity) ?? [])
    });
    if (converted) {
      playable.push({
        detectedInstrument: converted.mapped.detectedInstrument,
        trackType: converted.mapped.trackType,
        instrumentId: converted.mapped.instrumentId,
        displayName: converted.mapped.displayName,
        notes: converted.notes
      });
    }
  }
  return {
    parts: playable,
    fidelity: {
      timingRequested: 'performance',
      timingApplied: input.timingApplied?.trim() || 'unreported',
      removedDuringStitch: input.stitch?.removedDuringStitch
        ?? instruments.reduce((sum, instrument) => sum + instrument.removedDuringStitch, 0),
      removedDuringConversion: instruments.reduce((sum, instrument) => sum + instrument.removedDuringConversion, 0),
      instruments
    }
  };
}

export function toFullArrangementRequest(
  plan: FullArrangementPlan,
  generationGroupId: string,
  options?: { projectFilePath?: string; timeSignature?: string }
): GenerateInstrumentRequest {
  const beats = beatsPerBarFromTimeSignature(options?.timeSignature);
  return {
    prompt: plan.prompt,
    isolatedPrompt: plan.isolatedPrompt,
    instrument: 'piano',
    key: plan.key,
    bpm: plan.bpm,
    bars: plan.bars ?? 0,
    monophonic: false,
    generationGroupId,
    mode: 'arrangement',
    ...(plan.useSourceDuration ? { useSourceDuration: true } : {}),
    ...(plan.requestedDurationSec != null ? { requestedDurationSec: plan.requestedDurationSec } : {}),
    ...(options?.projectFilePath ? { projectFilePath: options.projectFilePath } : {}),
    ...(beats !== 4 ? { beatsPerBar: beats } : {})
  };
}
