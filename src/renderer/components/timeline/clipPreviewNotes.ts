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
  isGhost?: boolean;
  pending?: {
    status: string;
    proposedProject: MusicProject;
    affected: { clipIdsModified: string[] };
  } | null;
  sessionFreeze?: { min: number; max: number } | null;
  trackRange?: { min: number; max: number } | null;
  highlightActive?: boolean;
}): {
  notes: MidiNoteEvent[];
  freezePitchRange: boolean;
  noteRangeMin?: number;
  noteRangeMax?: number;
} {
  const { clip, isGhost, pending, sessionFreeze, trackRange, highlightActive } = args;
  const proposedSwap = Boolean(
    !isGhost
    && pending?.status === 'preview'
    && pending.affected.clipIdsModified.includes(clip.id)
  );
  let notes = clip.notes;
  if (proposedSwap) {
    const proposed = findProposedClip(pending!.proposedProject, clip.id);
    if (proposed) {
      notes = proposed.notes;
    }
  }
  const liveRange = midiRangeFromNotes(clip.notes);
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
