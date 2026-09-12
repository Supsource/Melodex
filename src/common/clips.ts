import { getClipLength, getClipStartBar } from './project';
import type { Clip, MidiClip, MidiGenNote, MidiNoteEvent, TrackType } from './types';
import { PPQ } from './types';

export const barsToTicks = (bars: number, ppq = PPQ, beatsPerBar = 4): number =>
  Math.round(bars * Math.max(1, beatsPerBar) * ppq);

export const ticksToBars = (ticks: number, ppq = PPQ, beatsPerBar = 4): number =>
  ticks / (Math.max(1, beatsPerBar) * ppq);

/** MIDI note velocity: UI + audio expect 1–127; generators may still emit 0–1. */
export function normalizeNoteVelocity(velocity: unknown): number {
  if (typeof velocity !== 'number' || !Number.isFinite(velocity)) {
    return 100;
  }
  if (velocity > 0 && velocity <= 1) {
    return Math.max(1, Math.min(127, Math.round(velocity * 127)));
  }
  return Math.max(1, Math.min(127, Math.round(velocity)));
}

/**
 * Clip notes use `startTick` / `durationTicks` relative to clip start. During generation, `time` /
 * `duration` are timeline-local bars; `note()` incorrectly set ticks from absolute bar indices.
 */
export function rebaseNoteTicksToClip(note: MidiNoteEvent, clipStartBar: number): MidiNoteEvent {
  const t0 = Math.max(0, Math.round(clipStartBar) - 1);
  const timeAbs =
    typeof note.time === 'number' && Number.isFinite(note.time) ? note.time : t0 + ticksToBars(note.startTick);
  const durationBars =
    typeof note.duration === 'number' && Number.isFinite(note.duration)
      ? note.duration
      : Math.max(1 / (4 * PPQ), ticksToBars(note.durationTicks));
  const rel = timeAbs - t0;
  return {
    ...note,
    startTick: Math.max(0, barsToTicks(rel)),
    durationTicks: Math.max(1, barsToTicks(durationBars)),
    velocity: normalizeNoteVelocity(note.velocity)
  };
}

export function rebaseClipNotesToClipStart(
  notes: MidiNoteEvent[],
  clipStartBar: number,
  channelOverride?: number
): MidiNoteEvent[] {
  return notes.map((n) => {
    const r = rebaseNoteTicksToClip(n, clipStartBar);
    return channelOverride !== undefined ? { ...r, channel: channelOverride } : r;
  });
}

/** Clip-relative ticks are canonical; `time`/`duration` are derived for timeline consumers. */
export function attachNoteBarTimesFromTicks(
  note: MidiNoteEvent,
  clip: Pick<Clip, 'startBar' | 'barStart'>,
  beatsPerBar = 4
): MidiNoteEvent {
  const t0 = getClipStartBar(clip) - 1;
  const bpb = Math.max(1, beatsPerBar);
  return {
    ...note,
    time: t0 + ticksToBars(note.startTick, PPQ, bpb),
    duration: ticksToBars(Math.max(1, note.durationTicks), PPQ, bpb)
  };
}

/** Fix in-memory clips where `time` is correct but `startTick` was derived from absolute bars. */
export function healMidiNoteTimingForClip(
  note: MidiNoteEvent,
  clip: Pick<Clip, 'startBar' | 'barStart' | 'length' | 'lengthBars' | 'barLength'>,
  beatsPerBar = 4
): MidiNoteEvent {
  const t0 = getClipStartBar(clip) - 1;
  const len = getClipLength(clip);
  const t1 = t0 + len;
  const bpb = Math.max(1, beatsPerBar);
  const absFromTicks = t0 + ticksToBars(note.startTick, PPQ, bpb);
  const ticksInClip =
    Number.isFinite(note.startTick) && absFromTicks >= t0 - 1e-3 && absFromTicks < t1 - 1e-3;
  if (ticksInClip) {
    return { ...note, velocity: normalizeNoteVelocity(note.velocity) };
  }
  const absTime = typeof note.time === 'number' && Number.isFinite(note.time) ? note.time : Number.NaN;
  const timeLooksInClip = absTime >= t0 - 1e-3 && absTime < t1 - 1e-3;
  if (Number.isFinite(absTime) && timeLooksInClip) {
    const dur =
      typeof note.duration === 'number' && Number.isFinite(note.duration)
        ? note.duration
        : ticksToBars(note.durationTicks, PPQ, bpb);
    return {
      ...note,
      startTick: Math.max(0, barsToTicks(absTime - t0, PPQ, bpb)),
      durationTicks: Math.max(1, barsToTicks(dur, PPQ, bpb)),
      velocity: normalizeNoteVelocity(note.velocity)
    };
  }
  return { ...note, velocity: normalizeNoteVelocity(note.velocity) };
}

export const ticksToSeconds = (ticks: number, bpm: number, ppq = PPQ): number => (ticks / ppq) * (60 / bpm);

function clipStart0(clip: Pick<Clip, 'startBar' | 'barStart'>): number {
  return getClipStartBar(clip) - 1;
}

export function noteTimelineStartBars(clip: Pick<Clip, 'startBar' | 'barStart'>, note: Pick<MidiNoteEvent, 'startTick'>): number {
  return clipStart0(clip) + ticksToBars(note.startTick);
}

export function midiChannelForTrackType(type: TrackType): number {
  return ['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion'].includes(type) ? 9 : 0;
}

/** 16-char note ids. Prefix-slicing generated tokens (`353245:drums-ai-…`) collides hundreds of notes. */
export function makeUniqueNoteId(
  note: Pick<MidiNoteEvent, 'id' | 'startTick' | 'pitch'> & { midi?: number },
  index: number,
  used: Set<string>
): string {
  const seed = `${note.id ?? ''}:${note.startTick}:${note.pitch ?? note.midi}:${index}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let n = 0;
  let id = `n${(hash >>> 0).toString(36)}${index.toString(36)}`.slice(0, 16);
  while (used.has(id)) {
    n += 1;
    id = `n${((hash + n) >>> 0).toString(36)}${n.toString(36)}`.slice(0, 16);
  }
  return id;
}

export function uniquifyNoteIds(notes: MidiNoteEvent[]): MidiNoteEvent[] {
  const used = new Set<string>();
  let changed = false;
  const out = notes.map((note, index) => {
    if (note.id && !used.has(note.id)) {
      used.add(note.id);
      return note;
    }
    changed = true;
    const id = makeUniqueNoteId(note, index, used);
    used.add(id);
    return { ...note, id };
  });
  return changed ? out : notes;
}

export function genNotesToClipTickNotes(notes: MidiGenNote[], clipStartBar: number, channel: number): MidiNoteEvent[] {
  const t0 = clipStartBar - 1;
  const used = new Set<string>();
  return notes.map((n, i) => {
    const startTick = Math.max(0, barsToTicks(n.time - t0));
    const id = makeUniqueNoteId({ id: n.id, startTick, pitch: n.midi }, i, used);
    used.add(id);
    return {
      id,
      midi: Math.max(0, Math.min(127, Math.round(n.midi))),
      pitch: Math.max(0, Math.min(127, Math.round(n.midi))),
      startTick,
      durationTicks: Math.max(1, barsToTicks(n.duration)),
      time: n.time,
      duration: n.duration,
      velocity: Math.max(1, Math.min(127, Math.round(n.velocity * 127))),
      channel,
      ...(n.articulation && n.articulation !== 'normal' ? { articulation: n.articulation } : {})
    };
  });
}

const CLIP_TICK_EPS = 2;

function withinClipTickBounds(note: MidiNoteEvent, lengthBars: number): boolean {
  const clipLen = barsToTicks(lengthBars);
  return note.startTick >= -CLIP_TICK_EPS && note.startTick < clipLen - CLIP_TICK_EPS;
}

export function syncClipFields<T extends Omit<Clip, 'barStart' | 'barLength' | 'lengthBars'>>(
  clip: T
): T & Pick<Clip, 'barStart' | 'barLength' | 'lengthBars'> {
  const legacyClip = clip as T & Partial<Pick<Clip, 'barStart' | 'barLength' | 'lengthBars'>>;
  const startBar = Math.max(1, clip.startBar ?? legacyClip.barStart ?? 1);
  const rawLength = clip.length ?? legacyClip.lengthBars ?? legacyClip.barLength ?? 1;
  const length = Math.max(1 / 1920, Number.isFinite(rawLength) ? rawLength : 1);

  return {
    ...clip,
    startBar,
    length,
    lengthBars: length,
    barStart: startBar,
    barLength: length
  };
}

/** Clip notes are stored relative to the clip start; moving the clip does not change note ticks. */
export function shiftClipNotes(notes: MidiNoteEvent[], _deltaBars: number): MidiNoteEvent[] {
  return notes;
}

export function trimClipNotes(notes: MidiNoteEvent[], _startBar: number, lengthBars: number): MidiNoteEvent[] {
  return notes.filter((note) => withinClipTickBounds(note, lengthBars));
}

/** Right-hand clip after split: subtract the left clip length in ticks. */
export function rebaseClipNotesForSplitRight(notes: MidiNoteEvent[], leftLengthBars: number): MidiNoteEvent[] {
  const delta = barsToTicks(leftLengthBars);
  return notes
    .map((n) => ({
      ...n,
      startTick: n.startTick - delta
    }))
    .filter((n) => n.startTick >= -CLIP_TICK_EPS);
}

export function withClipPlacement(clip: MidiClip, startBar: number, length: number): MidiClip {
  return syncClipFields({
    ...clip,
    startBar,
    length
  });
}

/** Split a clip-relative note at `splitTick`. Returns null if the cut is too close to either edge. */
export function splitMidiNoteAtTick(note: MidiNoteEvent, splitTick: number): [MidiNoteEvent, MidiNoteEvent] | null {
  const start = note.startTick;
  const dur = note.durationTicks;
  if (!Number.isFinite(splitTick) || !Number.isFinite(start) || !Number.isFinite(dur) || dur <= 2) {
    return null;
  }
  const end = start + dur;
  if (splitTick <= start + 1 || splitTick >= end - 1) {
    return null;
  }
  const leftDur = splitTick - start;
  const rightDur = end - splitTick;
  const left: MidiNoteEvent = {
    ...note,
    durationTicks: leftDur,
    ...(typeof note.duration === 'number' ? { duration: ticksToBars(leftDur) } : {})
  };
  const right: MidiNoteEvent = {
    ...note,
    id: crypto.randomUUID().slice(0, 16),
    startTick: splitTick,
    durationTicks: rightDur,
    ...(typeof note.time === 'number' ? { time: note.time + ticksToBars(leftDur) } : {}),
    ...(typeof note.duration === 'number' ? { duration: ticksToBars(rightDur) } : {})
  };
  return [left, right];
}
