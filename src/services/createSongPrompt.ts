import { isExplicitNewSongPrompt } from '../musicEngine/actionValidator';

function normalize(text: string): string {
  return text.trim().toLowerCase();
}

function wantsCreateSong(t: string): boolean {
  return (
    /\b(create|make|generate|build|start|compose|sketch)\b/.test(t) &&
    /\b(beat|song|track|project|arrangement|jam|loop)\b/.test(t)
  );
}

export function promptWantsCreateSong(prompt: string): boolean {
  return wantsCreateSong(normalize(prompt));
}

/**
 * Intent: the user asked to generate a new musical work (beat/song/music).
 * Article (a/an/some) is optional so "generate cinematic music beat" matches.
 * Does not match lone nouns like "track"/"project"/"arrangement" or "start the …".
 */
const NEW_SONG_WORK_RE =
  /\b(generate|create|compose|produce|make|build|sketch)\s+(?:me\s+)?(?:(?:a|an|some)\s+)?(?:[\w'-]+(?:\s+[\w'-]+){0,4}\s+)?(beat|song|music)\b/;

export function isExplicitNewSongGenerationPrompt(prompt: string): boolean {
  const t = prompt.trim().toLowerCase();
  if (t.length === 0) {
    return false;
  }
  if (NEW_SONG_WORK_RE.test(t)) {
    return true;
  }
  return isExplicitNewSongPrompt(prompt);
}

/** Empty-project create/generate-song intent: skip Copilot tools and fail closed if no MIDI. */
export function isEmptyProjectCreateSongPrompt(prompt: string): boolean {
  return promptWantsCreateSong(prompt) || isExplicitNewSongGenerationPrompt(prompt);
}
