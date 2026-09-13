import { isExplicitNewSongPrompt } from '../musicEngine/actionValidator';

function normalize(text: string): string {
  return text.trim().toLowerCase();
}

/** Production units that imply a new arrangement, including a requested melody/hook. */
const MUSICAL_WORK_NOUN =
  'beat|song|music|track|project|arrangement|jam|loop|melody|hook|riff|tune|instrumental|soundtrack|groove|demo';

function wantsCreateSong(t: string): boolean {
  return (
    /\b(create|make|generate|build|start|compose|sketch|produce)\b/.test(t) &&
    new RegExp(`\\b(?:${MUSICAL_WORK_NOUN})\\b`).test(t)
  );
}

export function promptWantsCreateSong(prompt: string): boolean {
  return wantsCreateSong(normalize(prompt));
}

/**
 * Intent: the user asked to generate a new musical work (beat/song/music/melody).
 * Article (a/an/some) is optional so "generate cinematic music beat" matches.
 * Does not match lone nouns like "track"/"project"/"arrangement" or "start the …".
 */
const NEW_SONG_WORK_RE =
  /\b(generate|create|compose|produce|make|build|sketch)\s+(?:me\s+)?(?:(?:a|an|some)\s+)?(?:[\w'-]+(?:\s+[\w'-]+){0,4}\s+)?(beat|song|music|melody|hook|riff|tune|instrumental|soundtrack|groove|lead|solo)\b/;

/** "generate rock" / "create a jazz" without beat/song/melody. */
const GENERATE_GENRE_RE =
  /\b(generate|create|compose|produce|build|sketch)\s+(?:me\s+)?(?:(?:a|an|some)\s+)?(?:[\w'-]+\s+){0,4}(lo-?fi|hip-?hop|rock|jazz|edm|cinematic|ambient|pop|metal|funk|indie|r&b|rnb|soul|house|trap)\b/;

export function isExplicitNewSongGenerationPrompt(prompt: string): boolean {
  const t = prompt.trim().toLowerCase();
  if (t.length === 0) {
    return false;
  }
  if (NEW_SONG_WORK_RE.test(t) || GENERATE_GENRE_RE.test(t)) {
    return true;
  }
  return isExplicitNewSongPrompt(prompt);
}

/** Empty-project create/generate-song intent: skip Copilot tools and fail closed if no MIDI. */
export function isEmptyProjectCreateSongPrompt(prompt: string): boolean {
  return promptWantsCreateSong(prompt) || isExplicitNewSongGenerationPrompt(prompt);
}
