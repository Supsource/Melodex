import type { Clip, MidiClip, MidiNoteEvent } from './types';

function withinClipBounds(note: MidiNoteEvent, startBar: number, lengthBars: number): boolean {
  const clipStart = startBar - 1;
  const clipEnd = clipStart + lengthBars;
  return note.time >= clipStart && note.time < clipEnd;
}

export function syncClipFields<T extends Omit<Clip, 'barStart' | 'barLength'>>(
  clip: T
): T & Pick<Clip, 'barStart' | 'barLength'> {
  return {
    ...clip,
    barStart: clip.startBar,
    barLength: clip.lengthBars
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

export function withClipPlacement(clip: MidiClip, startBar: number, lengthBars: number): MidiClip {
  return syncClipFields({
    ...clip,
    startBar,
    lengthBars
  });
}
