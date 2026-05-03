import { ticksToBars } from './clips';
import { clipStart0 } from './midiViewLayout';
import { getClipLength } from './project';
import type { Clip, MidiClip, MidiNoteEvent } from './types';

/** Aligns with `clipVisibleNotes` / clip editor visibility (half-open clip window on the timeline bar axis). */
const CLIP_TIME_EPS = 1e-4;

export type TimelineClipPick = Pick<Clip, 'startBar' | 'barStart' | 'lengthBars' | 'barLength' | 'length'>;

/**
 * True iff the note onset lies inside the clip’s timeline bounds [clipStart0, clipStart0 + lengthBars).
 */
export function isMidiNoteAudibleInClip(
  clip: TimelineClipPick,
  note: Pick<MidiNoteEvent, 'startTick'> & Partial<Pick<MidiNoteEvent, 'time'>>
): boolean {
  const t0 = clipStart0(clip);
  const t1 = t0 + getClipLength(clip);
  const onset =
    typeof note.startTick === 'number' && Number.isFinite(note.startTick)
      ? t0 + ticksToBars(note.startTick)
      : typeof note.time === 'number' && Number.isFinite(note.time)
        ? note.time
        : Number.NaN;
  if (!Number.isFinite(onset)) {
    return false;
  }
  return onset >= t0 - CLIP_TIME_EPS && onset < t1 - CLIP_TIME_EPS;
}

/**
 * Timeline bar positions for transport scheduling: attack/release derived from PPQ ticks + clip placement.
 * Returns null if the note should not sound for this clip.
 */
export function attackReleaseBarsInClipWindow(
  clip: TimelineClipPick,
  note: Pick<MidiNoteEvent, 'startTick' | 'durationTicks'> & Partial<Pick<MidiNoteEvent, 'time' | 'duration'>>
): { attackBars: number; releaseBars: number } | null {
  if (!isMidiNoteAudibleInClip(clip, note)) {
    return null;
  }
  const t0 = clipStart0(clip);
  const t1 = t0 + getClipLength(clip);
  const attackBars =
    typeof note.startTick === 'number' && Number.isFinite(note.startTick)
      ? t0 + ticksToBars(note.startTick)
      : (note.time ?? Number.NaN);
  const naturalEnd =
    typeof note.durationTicks === 'number' && Number.isFinite(note.durationTicks)
      ? attackBars + ticksToBars(note.durationTicks)
      : typeof note.duration === 'number' && Number.isFinite(note.duration)
        ? attackBars + note.duration
        : Number.NaN;
  if (!Number.isFinite(attackBars) || !Number.isFinite(naturalEnd)) {
    return null;
  }
  const releaseBars = Math.min(naturalEnd, t1);
  if (releaseBars <= attackBars + CLIP_TIME_EPS) {
    return null;
  }
  return { attackBars, releaseBars };
}

/** True if the clip has at least one valid note whose onset lies inside the clip window (same rule as the piano roll / audio schedule). */
export function clipHasTimelineNotes(clip: MidiClip): boolean {
  return clip.notes.some((n) =>
    isMidiNoteAudibleInClip(clip, n as Pick<MidiNoteEvent, 'startTick'> & Partial<Pick<MidiNoteEvent, 'time'>>)
  );
}
