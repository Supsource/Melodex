import type { JsonValue } from '../../common/types';
import { extractBpmFromText, type RoutedAiCommand } from '../aiCommandRouter';

type GenerationEngine = 'melodex' | 'lyria';

/** Local Copilot routes that run MIDI generation / regeneration. */
export const LOCAL_MIDI_GENERATION_ROUTE_KINDS: ReadonlySet<RoutedAiCommand['kind']> = new Set([
  'set_bpm',
  'nudge_bpm',
  'regenerate_bass',
  'add_melody_instrument',
  'boost_chorus_energy'
]);

export function isLocalMidiGenerationRoute(kind: RoutedAiCommand['kind']): boolean {
  return LOCAL_MIDI_GENERATION_ROUTE_KINDS.has(kind);
}

/**
 * When Engine is Lyria, skip local MIDI shortcuts so they cannot bypass Lyria.
 * Melodex engine is unchanged (this returns false).
 */
export function shouldBypassLocalMidiForLyria(
  engine: GenerationEngine,
  routeKind: RoutedAiCommand['kind']
): boolean {
  return engine === 'lyria' && isLocalMidiGenerationRoute(routeKind);
}

export function shouldSkipAnthropicCopilotForLyria(engine: GenerationEngine): boolean {
  return engine === 'lyria';
}

const KEY_REGEX = /\b([A-G](?:#|b)?)\s*(minor|major|min|maj)\b/i;

function extractKeyFromPrompt(prompt: string): string | undefined {
  const match = prompt.match(KEY_REGEX);
  if (!match?.[1] || !match[2]) {
    return undefined;
  }
  const letter = match[1][0]!.toUpperCase();
  const accidental = match[1].slice(1);
  const quality = /min/i.test(match[2]) ? 'Minor' : 'Major';
  return `${letter}${accidental} ${quality}`;
}

function extractGenreFromPrompt(prompt: string): string | undefined {
  const t = prompt.toLowerCase();
  if (/\blo-?fi\b|\blofi\b/.test(t)) {
    return 'lofi';
  }
  if (/\bhip\s*-?hop\b/.test(t)) {
    return 'hiphop';
  }
  return undefined;
}

function extractMoodFromPrompt(prompt: string): string | undefined {
  const t = prompt.toLowerCase();
  if (/\bchill\b|\brelax/.test(t)) {
    return 'chill';
  }
  if (/\benergetic\b|\bupbeat\b/.test(t)) {
    return 'energetic';
  }
  return undefined;
}

/** Lightweight intent from the user prompt when the interpreter omits create_song. */
export function extractLyriaIntentFromPrompt(prompt: string): Record<string, JsonValue> {
  const params: Record<string, JsonValue> = {};
  const bpm = extractBpmFromText(prompt);
  if (bpm !== null) {
    params.bpm = bpm;
  }
  const key = extractKeyFromPrompt(prompt);
  if (key) {
    params.key = key;
  }
  const genre = extractGenreFromPrompt(prompt);
  if (genre) {
    params.genre = genre;
  }
  const mood = extractMoodFromPrompt(prompt);
  if (mood) {
    params.mood = mood;
  }
  return params;
}

export function resolveLyriaSongParams(
  createSongParams: Record<string, JsonValue> | undefined,
  prompt: string
): Record<string, JsonValue> {
  return {
    ...extractLyriaIntentFromPrompt(prompt),
    ...(createSongParams ?? {})
  };
}
