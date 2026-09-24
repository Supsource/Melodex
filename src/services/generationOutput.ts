import { resolveClipNotes } from '../common/patterns';
import { getTrackClips } from '../common/tracks';
import type { Clip, MidiNoteEvent, MusicAction, MusicProject, Track } from '../common/types';
import { isEmptyProjectCreateSongPrompt } from './createSongPrompt';
import { isGenerateInstrumentPrompt } from '../common/generateInstrument';
import { MUSIC_PLAN_SCHEMA } from './musicPlan';

export const GENERATION_NO_PLAN_ERROR =
  'Generation failed: the request did not produce a song plan.';
export const GENERATION_NO_MUSIC_ERROR =
  'Generation failed: no musical content was produced.';

function isPlayableMidiNote(note: MidiNoteEvent): boolean {
  return (
    Number.isFinite(note.pitch) &&
    note.pitch >= 0 &&
    note.pitch <= 127 &&
    Number.isFinite(note.startTick) &&
    Number.isFinite(note.durationTicks) &&
    note.durationTicks >= 1
  );
}

function clipMusicLine(project: MusicProject, track: Track, clip: Clip): string | null {
  if (clip.kind === 'audio') {
    return null;
  }
  const notes = resolveClipNotes(clip, project).filter(isPlayableMidiNote);
  if (notes.length === 0) {
    return null;
  }
  const notePart = notes
    .map((note) => `${note.pitch}:${note.startTick}:${note.durationTicks}`)
    .sort()
    .join(',');
  return [
    track.id,
    track.name,
    String(clip.startBar),
    String(clip.lengthBars ?? clip.length ?? 1),
    clip.patternRef ?? '',
    notePart
  ].join('|');
}

export function projectMusicSignature(project: MusicProject): string[] {
  const lines: string[] = [];
  for (const track of project.tracks) {
    for (const clip of getTrackClips(track)) {
      const line = clipMusicLine(project, track, clip);
      if (line) {
        lines.push(line);
      }
    }
  }
  return lines.sort();
}

/**
 * True only when `after` contains note-bearing MIDI that did not exist on `before`.
 * Tempo/key/metadata and leftover notes from the snapshot do not count.
 * Pattern-backed clips resolve notes via `project.patterns`.
 */
export function projectHasGeneratedMusicalContent(
  before: MusicProject,
  after: MusicProject
): boolean {
  const beforeSig = projectMusicSignature(before);
  const afterSig = projectMusicSignature(after);
  if (afterSig.length === 0) {
    return false;
  }
  const beforeSet = new Set(beforeSig);
  return afterSig.some((line) => !beforeSet.has(line));
}

export function hasValidCreateSongPlan(actions: MusicAction[]): boolean {
  const action = actions.find((entry) => entry.type === 'create_song');
  if (!action) {
    return false;
  }
  return MUSIC_PLAN_SCHEMA.safeParse(action.parameters.musicPlan).success;
}

export function assertValidCreateSongPlan(actions: MusicAction[]): MusicAction {
  const action = actions.find((entry) => entry.type === 'create_song');
  if (!action || !hasValidCreateSongPlan(actions)) {
    throw new Error(GENERATION_NO_PLAN_ERROR);
  }
  return action;
}

/** Empty-project generate/create beat/song with no schema-valid create_song musicPlan. */
export function shouldRetryEmptyProjectCreateSongPlan(
  prompt: string,
  trackCount: number,
  actions: MusicAction[]
): boolean {
  return trackCount === 0 && isEmptyProjectCreateSongPrompt(prompt) && !isGenerateInstrumentPrompt(prompt) && !hasValidCreateSongPlan(actions);
}
