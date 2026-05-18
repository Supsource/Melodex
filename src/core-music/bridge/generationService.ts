import { generateSong } from '../generator/SongGenerator';
import { genSongToMusicProject } from './adapter';
import { buildSongIntent } from '../song-brain/SongBrain';
import { buildFullSongHarmonicPlan } from '../harmony/HarmonicArchitect';
import { interpretNaturalLanguage, applyPatchToIntent } from '../patch/PatchEngine';
import { generateSongFromIntent } from '../generator/SongGenerator';

export interface GenerateSongParams {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  seed?: number | undefined;
  durationBars?: number | undefined;
}

export interface EditSongParams {
  prompt: string;
  currentIntent?: object;
}

export function generateSongFromParams(params: GenerateSongParams) {
  const song = generateSong({
    tempo: params.tempo,
    key: params.key,
    genre: params.genre,
    mood: params.mood,
    seed: params.seed,
    durationBars: params.durationBars,
  });

  const project = genSongToMusicProject(song, `${params.genre} Song`);
  const intent = buildSongIntent({
    tempo: params.tempo,
    key: params.key,
    genre: params.genre,
    mood: params.mood,
    seed: params.seed,
    durationBars: params.durationBars,
  });

  return {
    project,
    intent,
    song,
  };
}

export function editSongWithPrompt(params: EditSongParams) {
  const interpretation = interpretNaturalLanguage(params.prompt);
  if (!interpretation) return null;

  const summary = interpretation.summary;

  return {
    patches: interpretation.patches,
    summary,
  };
}

export function applyEdits(intent: object, patches: unknown[]) {
  let currentIntent = { ...intent } as any;

  for (const patch of patches as any[]) {
    if (patch.type && patch.operations) {
      currentIntent = applyPatchToIntent(currentIntent, patch);
    }
  }

  const song = generateSongFromIntent(currentIntent);
  const project = genSongToMusicProject(song, 'Edited Song');

  return {
    project,
    intent: currentIntent,
    song,
  };
}
