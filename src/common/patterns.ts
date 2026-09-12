import { getTrackClips, setTrackClips } from './tracks';
import { uniquifyNoteIds } from './clips';
import type { Clip, MidiNoteEvent, MusicProject, Pattern } from './types';

/** Resolve the notes that should play for a clip (inline notes or linked pattern bank). */
export function resolveClipNotes(
  clip: Pick<Clip, 'notes' | 'patternRef'>,
  project: Pick<MusicProject, 'patterns'> | null | undefined
): MidiNoteEvent[] {
  if (clip.patternRef && project?.patterns?.length) {
    const pattern = project.patterns.find((p) => p.id === clip.patternRef);
    if (pattern) {
      return uniquifyNoteIds(pattern.notes ?? []);
    }
  }
  return uniquifyNoteIds(clip.notes ?? []);
}

export function findPattern(
  project: Pick<MusicProject, 'patterns'> | null | undefined,
  patternId: string
): Pattern | undefined {
  return project?.patterns?.find((p) => p.id === patternId);
}

export function upsertPattern(project: MusicProject, pattern: Pattern): MusicProject {
  const existing = project.patterns ?? [];
  const idx = existing.findIndex((p) => p.id === pattern.id);
  const patterns =
    idx >= 0
      ? existing.map((p, i) => (i === idx ? pattern : p))
      : [...existing, pattern];
  return { ...project, patterns };
}

export function duplicatePattern(project: MusicProject, patternId: string): MusicProject {
  const source = findPattern(project, patternId);
  if (!source) return project;
  const copy: Pattern = {
    ...source,
    id: crypto.randomUUID(),
    name: `${source.name} Copy`,
    notes: source.notes.map((n) => ({ ...n, id: crypto.randomUUID().slice(0, 16) }))
  };
  return upsertPattern(project, copy);
}

function cloneNotesUnique(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  return notes.map((note) => ({
    ...note,
    id: crypto.randomUUID().slice(0, 16)
  }));
}

export function clipIsPatternLinked(
  clip: Pick<Clip, 'patternRef'> | undefined
): boolean {
  return Boolean(clip?.patternRef);
}

/** Detach a linked clip into inline notes and clone notes so aliases cannot stay in lockstep. */
export function detachPatternRef(
  project: MusicProject,
  trackId: string,
  clipId: string
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (track.id !== trackId) return track;
      const clips = getTrackClips(track).map((clip) => {
        if (clip.id !== clipId) return clip;
        const { patternRef: _removed, ...rest } = clip;
        return {
          ...rest,
          notes: cloneNotesUnique(resolveClipNotes(clip, project)),
          pattern: clip.pattern || 'unique'
        };
      });
      return setTrackClips(track, clips);
    })
  };
}
