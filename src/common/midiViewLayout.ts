import { getClipStartBar } from './project';
import type { Clip, MidiNoteEvent } from './types';

export const PIANO_MIDI_MIN = 24; // C1
export const PIANO_MIDI_MAX = 108; // C8
/** Pixel height of one pitch lane — keep in sync with DAW feel (16px felt tiny on full-screen). */
export const PIANO_ROW_HEIGHT = 24;

export const DEFAULT_DRUM_LANE_MIDIS: readonly number[] = [36, 38, 42, 46, 41, 45, 49] as const;

export const DRUM_LANE_NAMES: Readonly<Record<number, string>> = {
  36: 'Kick',
  38: 'Snare',
  42: 'Closed Hat',
  46: 'Open Hat',
  41: 'Tom Low',
  45: 'Tom Mid',
  49: 'Crash'
};

export const DRUM_LANE_COUNT = DEFAULT_DRUM_LANE_MIDIS.length;
/** Rows: one per DEFAULT_DRUM_LANE_MIDIS, plus "Other" at this index. */
export const DRUM_OTHER_ROW = DEFAULT_DRUM_LANE_MIDIS.length;

export function barToX(time: number, pixelsPerBar: number): number {
  return time * pixelsPerBar;
}

export function durationToWidth(duration: number, pixelsPerBar: number): number {
  return duration * pixelsPerBar;
}

export function clipStart0(clip: Pick<Clip, 'startBar' | 'barStart'>): number {
  return getClipStartBar(clip) - 1;
}

export function filterValidNotes(notes: (MidiNoteEvent | null | undefined)[]): MidiNoteEvent[] {
  return notes.filter((n): n is MidiNoteEvent => {
    if (n == null) {
      return false;
    }
    return (
      typeof n.time === 'number' &&
      Number.isFinite(n.time) &&
      typeof n.duration === 'number' &&
      Number.isFinite(n.duration) &&
      typeof n.midi === 'number' &&
      Number.isFinite(n.midi)
    );
  });
}

export function noteXInClip(note: MidiNoteEvent, clip: Clip, pixelsPerBar: number): number {
  return barToX(note.time - clipStart0(clip), pixelsPerBar);
}

export type GridLine = { x: number; type: 'bar' | 'beat' };

export function getGridLines(totalBars: number, pixelsPerBar: number, beatsPerBar = 4): GridLine[] {
  const lines: GridLine[] = [];
  for (let bar = 0; bar < totalBars; bar++) {
    lines.push({ x: bar * pixelsPerBar, type: 'bar' });
    for (let beat = 1; beat < beatsPerBar; beat++) {
      lines.push({
        x: bar * pixelsPerBar + (beat / beatsPerBar) * pixelsPerBar,
        type: 'beat'
      });
    }
  }
  return lines;
}

export function midiToY(midi: number, rowHeight = PIANO_ROW_HEIGHT, midiMax = PIANO_MIDI_MAX): number {
  return (midiMax - midi) * rowHeight;
}

/**
 * One row per known GM drum pitch; unlisted pitches share the "Other" row at the bottom.
 */
export function drumMidiToRow(
  midi: number,
  rowHeight: number = PIANO_ROW_HEIGHT,
  orderedMidi = DEFAULT_DRUM_LANE_MIDIS
): { row: number; label: string } {
  const index = (orderedMidi as number[]).indexOf(midi);
  if (index >= 0) {
    return { row: index, label: DRUM_LANE_NAMES[midi] ?? `MIDI ${midi}` };
  }
  return { row: orderedMidi.length, label: 'Other' };
}

export function drumYFromRow(row: number, rowHeight: number = PIANO_ROW_HEIGHT): number {
  return row * rowHeight;
}

export function noteOpacityFromVelocity(velocity: number | undefined): number {
  if (typeof velocity !== 'number' || !Number.isFinite(velocity)) {
    return 0.75;
  }
  const t = Math.min(127, Math.max(0, velocity)) / 127;
  return 0.5 + t * 0.5;
}
