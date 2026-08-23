import type { Clip, MidiNoteEvent, MusicProject, Pattern } from './types';

/** Resolve the notes that should play for a clip (inline notes or linked pattern bank). */
export function resolveClipNotes(
  clip: Pick<Clip, 'notes' | 'patternRef'>,
  project: Pick<MusicProject, 'patterns'> | null | undefined
): MidiNoteEvent[] {
  if (clip.patternRef && project?.patterns?.length) {
    const pattern = project.patterns.find((p) => p.id === clip.patternRef);
    if (pattern) {
      return pattern.notes ?? [];
    }
  }
  return clip.notes ?? [];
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

/** Detach a linked clip into an inline-notes clip (Make Unique). */
export function detachPatternRef(
  project: MusicProject,
  trackId: string,
  clipId: string
): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map((track) => {
      if (track.id !== trackId) return track;
      const clips = (track.midiData?.clips ?? track.clips ?? []).map((clip) => {
        if (clip.id !== clipId || !clip.patternRef) return clip;
        const notes = resolveClipNotes(clip, project);
        const { patternRef: _removed, ...rest } = clip;
        return { ...rest, notes, pattern: clip.pattern || 'unique' };
      });
      return {
        ...track,
        clips,
        midiData: {
          ...(track.midiData ?? { clips: [] }),
          clips
        }
      };
    })
  };
}
