import type { CorpusDocument } from '../../corpus/document/types';
import type { ClipId, NoteEventId, TrackId } from '../../corpus/primitives/ids';
import type { TechniqueId } from '../../knowledge/primitives/ids';
import type { ClipLocation, NoteLocation, TrackLocation } from '../locations/types';

export interface CorpusIndex {
  readonly tracksById: ReadonlyMap<string, TrackLocation>;
  readonly clipsById: ReadonlyMap<string, ClipLocation>;
  readonly notesById: ReadonlyMap<string, NoteLocation>;
  readonly clipsByTrackId: ReadonlyMap<string, readonly ClipLocation[]>;
  readonly notesByClipId: ReadonlyMap<string, readonly NoteLocation[]>;
  readonly techniquesByClipId: ReadonlyMap<string, readonly TechniqueId[]>;
  readonly noteCount: number;
}

function noteCountInClip(document: CorpusDocument, clipIndex: number): number {
  const clip = document.clips[clipIndex];
  if (!clip) return 0;
  if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
    return clip.content.notes.length;
  }
  return 0;
}

/** Build deterministic lookup indexes for a corpus document. */
export function buildCorpusIndex(document: CorpusDocument): CorpusIndex {
  const tracksById = new Map<string, TrackLocation>();
  const clipsById = new Map<string, ClipLocation>();
  const notesById = new Map<string, NoteLocation>();
  const clipsByTrackId = new Map<string, ClipLocation[]>();
  const notesByClipId = new Map<string, NoteLocation[]>();
  const techniquesByClipId = new Map<string, TechniqueId[]>();

  document.tracks.forEach((track, trackIndex) => {
    const trackId = String(track.id);
    const clipCount = document.clips.filter((c) => String(c.trackId) === trackId).length;
    const location: TrackLocation = {
      trackId: track.id,
      trackIndex,
      path: `/tracks/${trackIndex}`,
      name: track.name,
      role: track.role,
      instrumentId: track.instrumentId,
      order: track.order,
      clipCount,
    };
    tracksById.set(trackId, location);
    clipsByTrackId.set(trackId, []);
  });

  let noteCount = 0;
  document.clips.forEach((clip, clipIndex) => {
    const trackId = String(clip.trackId);
    const notes = noteCountInClip(document, clipIndex);
    noteCount += notes;
    const location: ClipLocation = {
      clipId: clip.id,
      trackId: clip.trackId,
      clipIndex,
      path: `/clips/${clipIndex}`,
      startTick: clip.startTick,
      lengthTicks: clip.lengthTicks,
      kind: clip.kind,
      noteCount: notes,
    };
    clipsById.set(String(clip.id), location);
    const list = clipsByTrackId.get(trackId) ?? [];
    list.push(location);
    clipsByTrackId.set(trackId, list);

    const noteLocations: NoteLocation[] = [];
    if (clip.content.kind === 'midi' || clip.content.kind === 'hybrid') {
      clip.content.notes.forEach((note, noteIndex) => {
        const loc: NoteLocation = {
          noteId: note.id,
          clipId: clip.id,
          trackId: clip.trackId,
          clipIndex,
          noteIndex,
          path: `/clips/${clipIndex}/content/notes/${noteIndex}`,
          startTick: note.startTick,
          durationTicks: note.durationTicks,
          pitch: note.pitch,
          velocity: note.velocity,
        };
        notesById.set(String(note.id), loc);
        noteLocations.push(loc);
      });
      if (clip.content.techniqueIds) {
        techniquesByClipId.set(String(clip.id), [...clip.content.techniqueIds]);
      }
    }
    notesByClipId.set(String(clip.id), noteLocations);
  });

  return {
    tracksById,
    clipsById,
    notesById,
    clipsByTrackId,
    notesByClipId,
    techniquesByClipId,
    noteCount,
  };
}

export function asTrackKey(id: TrackId | string): string {
  return String(id);
}
export function asClipKey(id: ClipId | string): string {
  return String(id);
}
export function asNoteKey(id: NoteEventId | string): string {
  return String(id);
}
