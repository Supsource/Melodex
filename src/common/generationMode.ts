import { extractBarsFromText, extractBpmFromGeneratePrompt, extractKeyFromText } from './generateInstrument';
import { extractRequestedDurationSec, INSTRUMENTAL_ONLY_CONSTRAINT } from './fullArrangement';

export const GENERATION_MODES = ['midi', 'wav', 'instrument_only', 'instrument_vocals'] as const;

export type GenerationMode = (typeof GENERATION_MODES)[number];

export const DEFAULT_GENERATION_MODE: GenerationMode = 'midi';

export const GENERATION_MODE_LABELS: Record<GenerationMode, string> = {
  midi: 'MIDI',
  wav: 'WAV',
  instrument_only: 'Instrument Only',
  instrument_vocals: 'Instrument + Vocals'
};

const NEW_MUSIC_VERB = /\b(generate|create|make|compose|produce|build|sketch|give)\b/i;
const STRUCTURAL_EDIT_RE = /\b(remove|delete|mute|solo|unmute|reverb|delay|eq|filter)\b/i;
const COMPARATIVE_EDIT_RE = /\b(quieter|louder|softer|harder|darker|brighter)\b/i;
const EXISTING_TARGET_RE = /\b(this|the|my|that)\b/i;
const CHANGE_EDIT_RE = /\b(change|replace|edit|tweak|adjust|shorten|lengthen|transpose)\b/i;
const BAR_RANGE_RE = /\bbars?\s+\d+\s*[-–]\s*\d+\b/i;

export function isGenerationMode(value: unknown): value is GenerationMode {
  return typeof value === 'string' && (GENERATION_MODES as readonly string[]).includes(value);
}

export function generationOutput(mode: GenerationMode): 'midi' | 'audio' {
  return mode === 'midi' ? 'midi' : 'audio';
}

export function isClearProjectEdit(prompt: string): boolean {
  const text = prompt.trim();
  if (!text) {
    return false;
  }
  if (STRUCTURAL_EDIT_RE.test(text) || BAR_RANGE_RE.test(text)) {
    return true;
  }
  if (COMPARATIVE_EDIT_RE.test(text) && !(NEW_MUSIC_VERB.test(text) && !EXISTING_TARGET_RE.test(text))) {
    return true;
  }
  if (CHANGE_EDIT_RE.test(text) && !NEW_MUSIC_VERB.test(text)) {
    return true;
  }
  if (/\badd\b/i.test(text) && !/\b(generate|create|compose|produce)\b/i.test(text)) {
    return true;
  }
  return false;
}

export function isNewLyriaGeneration(prompt: string): boolean {
  const text = prompt.trim();
  if (!text || isClearProjectEdit(text) || !NEW_MUSIC_VERB.test(text)) {
    return false;
  }
  return true;
}

export interface LyriaRequestPlan {
  generationMode: GenerationMode;
  output: 'midi' | 'audio';
  userPrompt: string;
  lyriaPrompt: string;
  bars: number | null;
  requestedDurationSec: number | null;
  useSourceDuration: boolean;
  statedBpm: number | null;
  statedKey: string | null;
}

export function buildLyriaRequest(userPrompt: string, generationMode: GenerationMode): LyriaRequestPlan {
  const request = userPrompt.trim().replace(/\s+/g, ' ');
  const bars = extractBarsFromText(request);
  const requestedDurationSec = bars == null ? extractRequestedDurationSec(request) : null;
  const lines = [request];
  if (generationMode === 'midi' || generationMode === 'instrument_only') {
    lines.push(INSTRUMENTAL_ONLY_CONSTRAINT);
  }
  return {
    generationMode,
    output: generationOutput(generationMode),
    userPrompt: request,
    lyriaPrompt: lines.filter((line) => line.trim().length > 0).join(' '),
    bars,
    requestedDurationSec,
    useSourceDuration: bars == null && requestedDurationSec == null,
    statedBpm: extractBpmFromGeneratePrompt(request),
    statedKey: extractKeyFromText(request)
  };
}

export function lyriaSuccessMessage(mode: GenerationMode): string {
  switch (mode) {
    case 'midi':
      return 'Generated the arrangement and converted it into editable MIDI.';
    case 'wav':
      return 'Generated the audio and added it to the timeline.';
    case 'instrument_only':
      return 'Generated the instrumental.';
    case 'instrument_vocals':
      return 'Generated the song with vocals and instrumentation.';
  }
}

export function lyriaAudioTrackName(mode: GenerationMode): string {
  switch (mode) {
    case 'instrument_only':
      return 'Instrumental';
    case 'instrument_vocals':
      return 'Song';
    default:
      return 'Audio';
  }
}
