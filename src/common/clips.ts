import { getClipLength, getClipStartBar } from './project';
import type { Clip, MidiClip, MidiNoteEvent } from './types';

function withinClipBounds(note: MidiNoteEvent, startBar: number, lengthBars: number): boolean {
  const clipStart = startBar - 1;
  const clipEnd = clipStart + lengthBars;
  return note.time >= clipStart && note.time < clipEnd;
}

export function syncClipFields<T extends Omit<Clip, 'barStart' | 'barLength' | 'lengthBars'>>(
  clip: T
): T & Pick<Clip, 'barStart' | 'barLength' | 'lengthBars'> {
  const legacyClip = clip as T & Partial<Pick<Clip, 'barStart' | 'barLength' | 'lengthBars'>>;
  const startBar = Math.max(1, Math.round(clip.startBar ?? legacyClip.barStart ?? 1));
  const length = Math.max(1, Math.round(clip.length ?? legacyClip.lengthBars ?? legacyClip.barLength ?? 1));

  return {
    ...clip,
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
