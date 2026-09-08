import { resolveClipNotes } from '@common/patterns';
import { getTrackClips } from '@common/tracks';
import type { MidiClip, MidiNoteEvent, MusicProject, Track } from '@common/types';

export function noteMidi(note: MidiNoteEvent): number {
  if (typeof note.midi === 'number' && Number.isFinite(note.midi)) return note.midi;
  if (typeof note.pitch === 'number' && Number.isFinite(note.pitch)) return note.pitch;
  return 60;
}

export function midiRangeFromNotes(notes: MidiNoteEvent[]): { min: number; max: number } | null {
  if (notes.length === 0) {
    return null;
  }
  const vals = notes.map(noteMidi);
  return { min: Math.min(...vals), max: Math.max(...vals) };
}

export function previewPitchBounds(opts: {
  dataMin: number;
  dataMax: number;
  noteRangeMin?: number;
  noteRangeMax?: number;
  freezePitchRange: boolean;
}): { minMidi: number; maxMidi: number } {
  const lo = typeof opts.noteRangeMin === 'number' ? opts.noteRangeMin : opts.dataMin;
  const hi = typeof opts.noteRangeMax === 'number' ? opts.noteRangeMax : opts.dataMax;
  if (opts.freezePitchRange) {
    return { minMidi: lo, maxMidi: hi };
  }
  return { minMidi: Math.min(lo, opts.dataMin), maxMidi: Math.max(hi, opts.dataMax) };
}

export function findProposedClip(proposedProject: MusicProject, clipId: string): MidiClip | undefined {
  for (const track of proposedProject.tracks) {
    const found = getTrackClips(track).find((clip) => clip.id === clipId);
    if (found) {
      return found;
    }
  }
  return undefined;
}

export type PendingClipPreview = {
  status: string;
  proposedProject: MusicProject;
  affected: { clipIdsModified: string[]; clipIdsAdded?: string[] };
} | null;

function pendingTouchesClip(
  pending: PendingClipPreview | undefined,
  clipId: string,
  isGhost?: boolean | undefined
): boolean {
  if (isGhost || pending?.status !== 'preview') {
    return false;
  }
  const { clipIdsModified, clipIdsAdded } = pending.affected;
  return clipIdsModified.includes(clipId) || Boolean(clipIdsAdded?.includes(clipId));
}

/** One note array for timeline thumbnails and the piano roll during AI preview. */
export function notesForClipPreview(args: {
  clip: MidiClip;
  liveProject?: MusicProject | null | undefined;
  isGhost?: boolean | undefined;
  pending?: PendingClipPreview | undefined;
}): MidiNoteEvent[] {
  const { clip, liveProject, isGhost, pending } = args;
  if (pendingTouchesClip(pending, clip.id, isGhost)) {
    const proposed = findProposedClip(pending!.proposedProject, clip.id);
    if (proposed) {
      return resolveClipNotes(proposed, pending!.proposedProject);
    }
  }
  return resolveClipNotes(clip, liveProject);
}

/** Inline notes only so resolveClipNotes cannot fall back to a live pattern bank. */
export function clipWithPreviewNotes(clip: MidiClip, notes: MidiNoteEvent[]): MidiClip {
  const { patternRef: _removed, ...rest } = clip;
  return { ...rest, notes };
}

export function trackPitchRange(track: Pick<Track, 'midiData'>): { min: number; max: number } | null {
  const min = track.midiData?.noteRangeMin;
  const max = track.midiData?.noteRangeMax;
  if (typeof min === 'number' && typeof max === 'number') {
    return { min, max };
  }
  return null;
}

export function buildAiPitchFreezeMap(
  project: MusicProject,
  clipIds: string[]
): Record<string, { min: number; max: number }> {
  const wanted = new Set(clipIds);
  const out: Record<string, { min: number; max: number }> = {};
  for (const track of project.tracks) {
    const trackRange = trackPitchRange(track);
    for (const clip of getTrackClips(track)) {
      if (!wanted.has(clip.id)) {
        continue;
      }
      const fromNotes = midiRangeFromNotes(resolveClipNotes(clip, project));
      const range = fromNotes ?? trackRange;
      if (range) {
        out[clip.id] = range;
      }
    }
  }
  return out;
}

export function resolveClipMidiPreview(args: {
  clip: MidiClip;
  liveProject?: MusicProject | null | undefined;
  isGhost?: boolean | undefined;
  pending?: PendingClipPreview | undefined;
  sessionFreeze?: { min: number; max: number } | null | undefined;
  trackRange?: { min: number; max: number } | null | undefined;
  highlightActive?: boolean | undefined;
}): {
  notes: MidiNoteEvent[];
  freezePitchRange: boolean;
  noteRangeMin?: number;
  noteRangeMax?: number;
} {
  const { clip, liveProject, isGhost, pending, sessionFreeze, trackRange, highlightActive } = args;
  const proposedSwap = pendingTouchesClip(pending, clip.id, isGhost);
  const notes = notesForClipPreview({ clip, liveProject, isGhost, pending });
  const liveRange = midiRangeFromNotes(resolveClipNotes(clip, liveProject));
  const freeze = sessionFreeze
    ?? (proposedSwap ? liveRange : null)
    ?? (highlightActive ? trackRange : null)
    ?? null;
  return {
    notes,
    freezePitchRange: Boolean(freeze),
    ...(freeze ? { noteRangeMin: freeze.min, noteRangeMax: freeze.max } : {})
  };
}
