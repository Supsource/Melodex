import { clipStart0, filterValidNotes } from './midiViewLayout';
import { getClipLength } from './project';
import type { Clip, MidiClip, MidiNoteEvent } from './types';

/** Aligns with `clipVisibleNotes` / clip editor visibility (half-open clip window on the timeline bar axis). */
const CLIP_TIME_EPS = 1e-4;

export type TimelineClipPick = Pick<Clip, 'startBar' | 'barStart' | 'lengthBars' | 'barLength' | 'length'>;

/**
 * True iff the note onset lies inside the clip’s timeline bounds [clipStart0, clipStart0 + lengthBars).
 */
export function isMidiNoteAudibleInClip(clip: TimelineClipPick, note: Pick<MidiNoteEvent, 'time'>): boolean {
  const t0 = clipStart0(clip);
  const t1 = t0 + getClipLength(clip);
  return note.time >= t0 - CLIP_TIME_EPS && note.time < t1 - CLIP_TIME_EPS;
}

/**
 * Timeline bar positions for transport scheduling: attack at `note.time`, release clamped so the note doesn’t extend past the clip end.
 * Returns null if the note should not sound for this clip.
 */
export function attackReleaseBarsInClipWindow(
  clip: TimelineClipPick,
  note: Pick<MidiNoteEvent, 'time' | 'duration'>
): { attackBars: number; releaseBars: number } | null {
  if (!isMidiNoteAudibleInClip(clip, note)) {
    return null;
  }
  const t1 = clipStart0(clip) + getClipLength(clip);
  const attackBars = note.time;
  const naturalEnd = note.time + note.duration;
  const releaseBars = Math.min(naturalEnd, t1);
  if (releaseBars <= attackBars + CLIP_TIME_EPS) {
    return null;
  }
  return { attackBars, releaseBars };
}

/** True if the clip has at least one valid note whose onset lies inside the clip window (same rule as the piano roll / audio schedule). */
export function clipHasTimelineNotes(clip: MidiClip): boolean {
  return filterValidNotes(clip.notes).some((n) => isMidiNoteAudibleInClip(clip, n));
}
