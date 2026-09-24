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

/** Unspecified full arrangements stay inside the 60s Mirelo window at typical tempos. */
export const FULL_ARRANGEMENT_DEFAULT_BARS = 16;

export interface FullArrangementPlan {
  mode: 'full_arrangement';
  lyriaCalls: 1;
  bars: number;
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

export function buildFullArrangementLyriaPrompt(
  userPrompt: string,
  musical?: { bars?: number; bpm?: number; key?: string }
): string {
  const request = userPrompt.trim().replace(/\s+/g, ' ');
  const lines = [request];
  if (typeof musical?.bars === 'number' && musical.bars > 0 && extractBarsFromText(request) == null) {
    lines.push(`${musical.bars}-bar arrangement.`);
  }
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
  const bars = extractBarsFromText(prompt) ?? FULL_ARRANGEMENT_DEFAULT_BARS;
  const requestedBpm = extractBpmFromGeneratePrompt(prompt);
  const requestedKey = extractKeyFromText(prompt);
  const empty = project.tracks.length === 0;
  return {
    mode: 'full_arrangement',
    lyriaCalls: 1,
    bars,
    bpm: requestedBpm ?? project.bpm,
    key: requestedKey ?? project.key,
    startBar: 1,
    applyProjectBpmKey: empty && (requestedBpm != null || requestedKey != null),
    prompt: prompt.trim(),
    isolatedPrompt: buildFullArrangementLyriaPrompt(prompt, {
      bars,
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
    { monophonic: mapped.monophonic, pitchPick: mapped.pitchPick, bars: input.bars }
  );
  if (notes.length === 0) {
    return null;
  }
  return { mapped, notes };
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
    bars: plan.bars,
    monophonic: false,
    generationGroupId,
    mode: 'arrangement',
    ...(options?.projectFilePath ? { projectFilePath: options.projectFilePath } : {}),
    ...(beats !== 4 ? { beatsPerBar: beats } : {})
  };
}
