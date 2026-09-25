import { extractBarsFromText, extractBpmFromGeneratePrompt, extractKeyFromText } from './generateInstrument';
import { extractRequestedDurationSec, INSTRUMENTAL_ONLY_CONSTRAINT } from './fullArrangement';

export const GENERATION_MODES = ['midi', 'wav', 'instrument_only', 'instrument_vocals', 'stems'] as const;

export type GenerationMode = (typeof GENERATION_MODES)[number];

export const DEFAULT_GENERATION_MODE: GenerationMode = 'midi';

export const GENERATION_MODE_LABELS: Record<GenerationMode, string> = {
  midi: 'MIDI',
  wav: 'WAV',
  instrument_only: 'Instrument Only',
  instrument_vocals: 'Instrument + Vocals',
  stems: 'Stems'
};

const NEW_MUSIC_VERBS = ['generate', 'create', 'make', 'compose', 'produce', 'build', 'sketch', 'give'] as const;

/** One insertion, deletion, substitution, or adjacent transposition. */
function editDistanceAtMostOne(left: string, right: string): boolean {
  if (left === right) {
    return true;
  }
  const lengthGap = Math.abs(left.length - right.length);
  if (lengthGap > 1) {
    return false;
  }
  let mismatches = 0;
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      i += 1;
      j += 1;
      continue;
    }
    mismatches += 1;
    if (mismatches > 1) {
      return false;
    }
    if (
      i + 1 < left.length
      && j + 1 < right.length
      && left[i] === right[j + 1]
      && left[i + 1] === right[j]
    ) {
      i += 2;
      j += 2;
      continue;
    }
    if (left.length > right.length) {
      i += 1;
    } else if (right.length > left.length) {
      j += 1;
    } else {
      i += 1;
      j += 1;
    }
  }
  if (i < left.length || j < right.length) {
    mismatches += 1;
  }
  return mismatches <= 1;
}

function hasNewMusicVerb(text: string): boolean {
  const tokens = text.toLowerCase().split(/[^a-z]+/).filter((token) => token.length > 0);
  return tokens.some((token) => {
    if ((NEW_MUSIC_VERBS as readonly string[]).includes(token)) {
      return true;
    }
    if (token.length < 6) {
      return false;
    }
    return NEW_MUSIC_VERBS.some((verb) => verb.length >= 6 && editDistanceAtMostOne(token, verb));
  });
}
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
  if (COMPARATIVE_EDIT_RE.test(text) && !(hasNewMusicVerb(text) && !EXISTING_TARGET_RE.test(text))) {
    return true;
  }
  if (CHANGE_EDIT_RE.test(text) && !hasNewMusicVerb(text)) {
    return true;
  }
  if (/\badd\b/i.test(text) && !/\b(generate|create|compose|produce)\b/i.test(text)) {
    return true;
  }
  return false;
}

export function isNewLyriaGeneration(prompt: string): boolean {
  const text = prompt.trim();
  if (!text || isClearProjectEdit(text) || !hasNewMusicVerb(text)) {
    return false;
  }
  return true;
}

/**
 * A multi-sentence song brief ("a Bollywood song with Hindi lyrics…") is a generation
 * request even when it never says "generate". Short mix commands stay edits.
 */
export function isSongDescription(prompt: string): boolean {
  const text = prompt.trim();
  if (text.length < 80 || isClearProjectEdit(text)) {
    return false;
  }
  if (!/\b(song|lyrics|lyric|vocal|vocals|melody|beat|hook|chorus|verse|instrumental|ballad)\b/i.test(text)) {
    return false;
  }
  const sentences = text.split(/[.!?\n]+/).filter((part) => part.trim().length > 0);
  return sentences.length >= 2 || text.length >= 160;
}

/** MIDI mode stays on the native Melodex generator. The other three modes call Lyria. */
export function shouldUseLyriaGeneration(prompt: string, generationMode: GenerationMode): boolean {
  if (generationMode === 'midi') {
    return false;
  }
  const text = prompt.trim();
  if (!text || isClearProjectEdit(text)) {
    return false;
  }
  return isNewLyriaGeneration(text) || isSongDescription(text);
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
    case 'stems':
      return 'Separated the song into Drums, Bass, Piano, Guitar, Other, and Vocals.';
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
