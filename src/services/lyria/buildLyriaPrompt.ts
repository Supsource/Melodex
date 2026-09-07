import type { JsonValue } from '../../common/types';

function asString(value: JsonValue | undefined): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function asNumber(value: JsonValue | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/**
 * Build a Lyria text prompt from the user request plus optional create_song intent.
 * BPM/key/style are hints only — they do not describe a Melodex MIDI arrangement.
 */
export function buildLyriaPrompt(userPrompt: string, createSongParams?: Record<string, JsonValue>): string {
  const parts: string[] = [userPrompt.trim()].filter((line) => line.length > 0);

  if (!createSongParams) {
    return parts.join('\n');
  }

  const style = asString(createSongParams.genre) ?? asString(createSongParams.style);
  const mood = asString(createSongParams.mood);
  const bpm = asNumber(createSongParams.bpm);
  const key = asString(createSongParams.key);
  const lengthBars = asNumber(createSongParams.lengthBars);

  const intent: string[] = [];
  if (style) {
    intent.push(`style ${style}`);
  }
  if (mood) {
    intent.push(`mood ${mood}`);
  }
  if (typeof bpm === 'number') {
    intent.push(`around ${Math.round(bpm)} BPM`);
  }
  if (key) {
    intent.push(`key ${key}`);
  }
  if (typeof lengthBars === 'number') {
    intent.push(`roughly ${Math.round(lengthBars)} bars if that fits a full song`);
  }

  if (intent.length > 0) {
    parts.push(
      `Generation intent (approximate; produce a complete song as audio, not a MIDI arrangement): ${intent.join(', ')}.`
    );
  }

  return parts.join('\n');
}
