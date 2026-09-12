import { getClipStartBar } from './project';
import { uniquifyNoteIds } from './clips';
import type { Clip, MidiNoteEvent } from './types';

/** Full MIDI note range for piano roll (128 rows: MIDI 0–127). */
export const PIANO_MIDI_MIN = 0;
export const PIANO_MIDI_MAX = 127;
/** Standard MIDI ticks per quarter note (editor quantization / clipboard math). */
export const MIDI_PPQ = 480;
/** Pixel height of one pitch lane in the melodic piano roll. */
export const PIANO_ROW_HEIGHT = 14;
/** Drum editor lane height (step grid rows). */
export const DRUM_ROW_HEIGHT = 26;

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/** MIDI note number → name like `C4`, `F#3` (sharp spelling). */
export function pitchToNoteName(midi: number): string {
  const m = Math.round(midi);
  const pc = ((m % 12) + 12) % 12;
  const oct = Math.floor(m / 12) - 1;
  return `${NOTE_NAMES_SHARP[pc] ?? 'C'}${oct}`;
}

/** Absolute timeline position in MIDI ticks (fractional OK). */
export function barsToTick(timeBars: number, beatsPerBar: number): number {
  const b = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  return timeBars * b * MIDI_PPQ;
}

export function tickToBars(tick: number, beatsPerBar: number): number {
  const b = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  return tick / (b * MIDI_PPQ);
}

/** Snap note onset (absolute bars) to the nearest grid step expressed in PPQ ticks. */
export function quantizeStartTimeToGridTicks(timeBars: number, snapBars: number, beatsPerBar: number): number {
  const b = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  const step = Math.max(1 / (b * 1024), snapBars);
  const startTick = timeBars * b * MIDI_PPQ;
  const gridTicks = step * b * MIDI_PPQ;
  const snappedTick = Math.round(startTick / gridTicks) * gridTicks;
  return Number(tickToBars(snappedTick, b).toFixed(6));
}

/** Snap clip-relative onset ticks to the project grid (matches timeline snap step in bars × beats × PPQ). */
export function quantizeStartTickToGrid(startTick: number, snapBars: number, beatsPerBar: number): number {
  const b = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  const stepBars = Math.max(1 / (b * 1024), snapBars);
  const gridTicks = stepBars * b * MIDI_PPQ;
  return Math.round(startTick / gridTicks) * gridTicks;
}

export function quantizeDurationTicksToGrid(durationTicks: number, snapBars: number, beatsPerBar: number): number {
  const b = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  const stepBars = Math.max(1 / (b * 1024), snapBars);
  const gridTicks = Math.max(1, Math.round(stepBars * b * MIDI_PPQ));
  const snapped = Math.round(durationTicks / gridTicks) * gridTicks;
  return Math.max(gridTicks, snapped);
}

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

/** Clip-relative tick → pixel X using the clip editor's meter (not `clips.ticksToBars`). */
export function tickToX(startTick: number, pixelsPerBar: number, beatsPerBar: number): number {
  return barToX(tickToBars(startTick, beatsPerBar), pixelsPerBar);
}

/** Pixel X → clip-relative tick. */
export function xToTick(x: number, pixelsPerBar: number, beatsPerBar: number): number {
  const px = pixelsPerBar > 0 ? pixelsPerBar : 1;
  return barsToTick(x / px, beatsPerBar);
}

/** Pixel Y → MIDI pitch (row centers map to integer pitches). */
export function yToMidi(y: number, rowHeight = PIANO_ROW_HEIGHT, midiMax = PIANO_MIDI_MAX): number {
  const rh = rowHeight > 0 ? rowHeight : PIANO_ROW_HEIGHT;
  return Math.round(midiMax - y / rh);
}

export function clipStart0(clip: Pick<Clip, 'startBar' | 'barStart'>): number {
  return getClipStartBar(clip) - 1;
}

export function filterValidNotes(notes: (MidiNoteEvent | null | undefined)[]): MidiNoteEvent[] {
  const out: MidiNoteEvent[] = [];
  for (const n of notes) {
    if (n == null) {
      continue;
    }
    const pitch =
      typeof n.pitch === 'number' && Number.isFinite(n.pitch)
        ? n.pitch
        : typeof n.midi === 'number' && Number.isFinite(n.midi)
          ? n.midi
          : Number.NaN;
    if (
      typeof n.startTick !== 'number' ||
      !Number.isFinite(n.startTick) ||
      typeof n.durationTicks !== 'number' ||
      !Number.isFinite(n.durationTicks) ||
      !Number.isFinite(pitch)
    ) {
      continue;
    }
    const channel =
      typeof n.channel === 'number' && Number.isFinite(n.channel) ? n.channel : 0;
    out.push({ ...n, pitch, channel });
  }
  return uniquifyNoteIds(out);
}

export function noteXInClip(
  note: MidiNoteEvent,
  _clip: Clip,
  pixelsPerBar: number,
  beatsPerBar = 4
): number {
  return tickToX(note.startTick, pixelsPerBar, beatsPerBar);
}

export type GridLine = { x: number; type: 'bar' | 'beat' | 'sub' };

export function getGridLines(
  totalBars: number,
  pixelsPerBar: number,
  beatsPerBar = 4,
  subStepBars = 0
): GridLine[] {
  const lines: GridLine[] = [];
  const bpb = Number.isFinite(beatsPerBar) && beatsPerBar > 0 ? beatsPerBar : 4;
  const beatBars = 1 / bpb;
  const seen = new Set<string>();
  const add = (x: number, type: GridLine['type']) => {
    const key = `${type}:${x.toFixed(3)}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    lines.push({ x, type });
  };

  for (let bar = 0; bar < totalBars; bar++) {
    add(bar * pixelsPerBar, 'bar');
    for (let beat = 1; beat < bpb; beat++) {
      add(bar * pixelsPerBar + (beat / bpb) * pixelsPerBar, 'beat');
    }
    if (subStepBars > 0 && subStepBars < beatBars - 1e-9) {
      for (let t = subStepBars; t < 1 - 1e-9; t += subStepBars) {
        const nearBeat = Math.abs(t / beatBars - Math.round(t / beatBars)) < 1e-6;
        if (nearBeat) {
          continue;
        }
        add(bar * pixelsPerBar + t * pixelsPerBar, 'sub');
      }
    }
  }
  return lines;
}

export function midiToY(midi: number, rowHeight = PIANO_ROW_HEIGHT, midiMax = PIANO_MIDI_MAX): number {
  return (midiMax - midi) * rowHeight;
}

/** Clip-relative start tick for a drum step (global step index, 16ths). */
export function drumStepStartTick(stepIndex: number): number {
  return stepIndex * (MIDI_PPQ / 4);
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

/** Kit lanes plus a row per off-kit pitch so the drum editor never hides notes. */
export function drumEditorRows(pitches: number[]): Array<{ pitch: number; label: string }> {
  const kit = [...DEFAULT_DRUM_LANE_MIDIS];
  const seen = new Set<number>(kit);
  const extra: number[] = [];
  for (const pitch of pitches) {
    const rounded = Math.round(pitch);
    if (!Number.isFinite(rounded) || seen.has(rounded)) {
      continue;
    }
    seen.add(rounded);
    extra.push(rounded);
  }
  extra.sort((a, b) => b - a);
  return [...kit, ...extra].map((pitch) => ({
    pitch,
    label: DRUM_LANE_NAMES[pitch] ?? pitchToNoteName(pitch)
  }));
}

export function noteOpacityFromVelocity(velocity: number | undefined): number {
  if (typeof velocity !== 'number' || !Number.isFinite(velocity)) {
    return 0.75;
  }
  const v =
    velocity > 0 && velocity <= 1 ? velocity * 127 : Math.min(127, Math.max(0, velocity));
  const t = Math.min(127, Math.max(0, v)) / 127;
  return 0.5 + t * 0.5;
}

/** Velocity for UI widgets that assume 1–127 (generators may store 0–1). */
export function displayMidiVelocity(velocity: number | undefined, fallback = 92): number {
  if (typeof velocity !== 'number' || !Number.isFinite(velocity)) {
    return fallback;
  }
  if (velocity > 0 && velocity <= 1) {
    return Math.max(1, Math.min(127, Math.round(velocity * 127)));
  }
  return Math.max(1, Math.min(127, Math.round(velocity)));
}
