import { getClipLength, getClipStartBar } from './project';
import type { Clip, MidiClip, MidiNoteEvent } from './types';

const BEATS_PER_BAR = 4;

function withinClipBounds(note: MidiNoteEvent, startBar: number, lengthBars: number): boolean {
  const clipStart = startBar - 1;
  const clipEnd = clipStart + lengthBars;
  return note.time >= clipStart && note.time < clipEnd;
}

/**
 * One bar of length in beat units (integer), for clips that are bar-quantized.
 * When bar and beat fields disagree (e.g. merge/patch updated `startBar` but left
 * stale `startBeat`), bar placement wins — same as DAW section boundaries.
 */
function placementFromCanonicalBars(startBarIn: number, lengthBarsIn: number): {
  startBeat: number;
  lengthBeats: number;
  startBar: number;
  length: number;
} {
  const startBar = Math.max(1, Math.round(startBarIn));
  const length = Math.max(1, Math.round(lengthBarsIn));
  const startBeat = Math.max(0, (startBar - 1) * BEATS_PER_BAR);
  const lengthBeats = Math.max(1, length * BEATS_PER_BAR);
  return { startBeat, lengthBeats, startBar, length };
}

export function syncClipFields<T extends Omit<Clip, 'barStart' | 'barLength' | 'lengthBars'>>(
  clip: T
): T & Pick<Clip, 'barStart' | 'barLength' | 'lengthBars' | 'startBeat' | 'lengthBeats'> {
  const legacyClip = clip as T & Partial<Pick<Clip, 'barStart' | 'barLength' | 'lengthBars' | 'startBeat' | 'lengthBeats'>>;
  const hasBeatPlacement = typeof legacyClip.startBeat === 'number' || typeof legacyClip.lengthBeats === 'number';
  const hasBarPlacement = typeof clip.startBar === 'number' || typeof legacyClip.barStart === 'number' || typeof clip.length === 'number' || typeof legacyClip.lengthBars === 'number' || typeof legacyClip.barLength === 'number';
  const startBeat = typeof legacyClip.startBeat === 'number'
    ? Math.max(0, Math.round(legacyClip.startBeat))
    : Math.max(0, (Math.round(clip.startBar ?? legacyClip.barStart ?? 1) - 1) * BEATS_PER_BAR);
  const lengthBeats = typeof legacyClip.lengthBeats === 'number'
    ? Math.max(1, Math.round(legacyClip.lengthBeats))
    : Math.max(1, Math.round((clip.length ?? legacyClip.lengthBars ?? legacyClip.barLength ?? 1) * BEATS_PER_BAR));
  const startBar = Math.floor(startBeat / BEATS_PER_BAR) + 1;
  const length = Math.max(1, Math.round(lengthBeats / BEATS_PER_BAR));

  if (hasBeatPlacement && hasBarPlacement) {
    const providedStartBar = Math.round(clip.startBar ?? legacyClip.barStart ?? startBar);
    const providedLengthBars = Math.round(clip.length ?? legacyClip.lengthBars ?? legacyClip.barLength ?? length);
    if (providedStartBar !== startBar || providedLengthBars !== length) {
      // Common after arrangement shift or copilot patch: `startBar` / `length` were
      // updated but `startBeat` / `lengthBeats` were still from the old clip.
      // Prefer explicit bar-based placement instead of failing generation.
      const canonical = placementFromCanonicalBars(providedStartBar, providedLengthBars);
      return {
        ...clip,
        ...canonical,
        lengthBars: canonical.length,
        barStart: canonical.startBar,
        barLength: canonical.length
      };
    }
  }

  return {
    ...clip,
    startBeat,
    lengthBeats,
    startBar,
    length,
    lengthBars: length,
    barStart: startBar,
    barLength: length
  };
}

export function shiftClipNotes(notes: MidiNoteEvent[], deltaBars: number): MidiNoteEvent[] {
  return notes.map((note) => ({
    ...note,
    time: Number((note.time + deltaBars).toFixed(3))
  }));
}

export function trimClipNotes(notes: MidiNoteEvent[], startBar: number, lengthBars: number): MidiNoteEvent[] {
  return notes.filter((note) => withinClipBounds(note, startBar, lengthBars));
}

export function withClipPlacement(clip: MidiClip, startBar: number, length: number): MidiClip {
  return syncClipFields({
    ...clip,
    startBar,
    length
  });
}
