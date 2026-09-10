import { healMidiNoteTimingForClip, ticksToBars } from './clips';
import { clipStart0 } from './midiViewLayout';
import { resolveClipNotes } from './patterns';
import { getClipLength } from './project';
import { PPQ, type Clip, type MidiClip, type MidiNoteEvent, type MusicProject } from './types';

/** Aligns with `clipVisibleNotes` / clip editor visibility (half-open clip window on the timeline bar axis). */
const CLIP_TIME_EPS = 1e-4;

export type TimelineClipPick = Pick<Clip, 'startBar' | 'barStart' | 'lengthBars' | 'barLength' | 'length'>;

/**
 * True iff the note onset lies inside the clip’s timeline bounds [clipStart0, clipStart0 + lengthBars).
 */
export function isMidiNoteAudibleInClip(
  clip: TimelineClipPick,
  note: Pick<MidiNoteEvent, 'startTick'> & Partial<Pick<MidiNoteEvent, 'time'>>,
  beatsPerBar = 4
): boolean {
  const t0 = clipStart0(clip);
  const t1 = t0 + getClipLength(clip);
  const bpb = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  const healed =
    typeof note.startTick === 'number' && Number.isFinite(note.startTick)
      ? healMidiNoteTimingForClip(note as MidiNoteEvent, clip, bpb)
      : note;
  const onset =
    typeof healed.startTick === 'number' && Number.isFinite(healed.startTick)
      ? t0 + ticksToBars(healed.startTick, PPQ, bpb)
      : typeof healed.time === 'number' && Number.isFinite(healed.time)
        ? healed.time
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
  note: Pick<MidiNoteEvent, 'startTick' | 'durationTicks'> & Partial<Pick<MidiNoteEvent, 'time' | 'duration'>>,
  beatsPerBar = 4
): { attackBars: number; releaseBars: number } | null {
  const bpb = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  const healed =
    typeof note.startTick === 'number' && Number.isFinite(note.startTick)
      ? healMidiNoteTimingForClip(note as MidiNoteEvent, clip, bpb)
      : note;
  if (!isMidiNoteAudibleInClip(clip, healed, bpb)) {
    return null;
  }
  const t0 = clipStart0(clip);
  const t1 = t0 + getClipLength(clip);
  const attackBars =
    typeof healed.startTick === 'number' && Number.isFinite(healed.startTick)
      ? t0 + ticksToBars(healed.startTick, PPQ, bpb)
      : (healed.time ?? Number.NaN);
  const naturalEnd =
    typeof healed.durationTicks === 'number' && Number.isFinite(healed.durationTicks)
      ? attackBars + ticksToBars(healed.durationTicks, PPQ, bpb)
      : typeof healed.duration === 'number' && Number.isFinite(healed.duration)
        ? attackBars + healed.duration
        : Number.NaN;
  if (!Number.isFinite(attackBars) || !Number.isFinite(naturalEnd)) {
    return null;
  }
  const releaseBars = Math.min(naturalEnd, t1);
  if (!Number.isFinite(releaseBars) || releaseBars <= attackBars + CLIP_TIME_EPS) {
    return null;
  }
  return { attackBars, releaseBars };
}

/** True if the clip has at least one valid note whose onset lies inside the clip window (same rule as the piano roll / audio schedule). */
export function clipHasTimelineNotes(
  clip: MidiClip,
  project?: Pick<MusicProject, 'patterns'> | null,
  beatsPerBar = 4
): boolean {
  if (clip.kind === 'audio') {
    return true;
  }
  const notes = resolveClipNotes(clip, project);
  return notes.some((n) =>
    isMidiNoteAudibleInClip(
      clip,
      n as Pick<MidiNoteEvent, 'startTick'> & Partial<Pick<MidiNoteEvent, 'time'>>,
      beatsPerBar
    )
  );
}

/** Live transport should skip inspector-muted clips (MIDI and audio). */
export function shouldScheduleClip(clip: Pick<MidiClip, 'muted'>): boolean {
  return !clip.muted;
}

/**
 * Piano-roll playhead in clip-local bars.
 * Clip preview uses a clip-local transport; arrangement playback uses global 0-based bars.
 */
export function clipLocalPlayheadBar(
  clip: TimelineClipPick,
  playheadBars0: number,
  isPlaying: boolean,
  clipPreviewClipId: string | null,
  clipId: string
): number | null {
  const len = getClipLength(clip);
  if (clipPreviewClipId === clipId) {
    return Math.max(0, Math.min(len, playheadBars0));
  }
  if (!isPlaying) {
    return null;
  }
  const t0 = clipStart0(clip);
  const t1 = t0 + len;
  if (playheadBars0 < t0 - CLIP_TIME_EPS || playheadBars0 >= t1 - CLIP_TIME_EPS) {
    return null;
  }
  return playheadBars0 - t0;
}
