import { barsToTicks } from '../../../src/common/clips';
import { PPQ, type MidiNoteEvent } from '../../../src/common/types';
import type { RuleNote } from '../../../src/music/musicTheory';

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function titleCase(value: string): string {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export function midiNote(
  id: string,
  pitch: number,
  startTick: number,
  durationTicks: number,
  velocity: number,
  channel: number
): MidiNoteEvent {
  return {
    id,
    pitch: clamp(Math.round(pitch), 0, 127),
    startTick: Math.max(0, Math.round(startTick)),
    durationTicks: Math.max(1, Math.round(durationTicks)),
    velocity: clamp(Math.round(velocity), 1, 127),
    channel
  };
}

export function hitsToNotes(
  hits: number[],
  pitch: number,
  bars: number,
  channel: number,
  durationBeats = 0.35,
  velocity = 100
): MidiNoteEvent[] {
  const notes: MidiNoteEvent[] = [];
  let index = 0;
  for (let bar = 0; bar < bars; bar += 1) {
    for (const beat of hits) {
      notes.push(
        midiNote(
          `h${index}`,
          pitch,
          Math.round((bar * 4 + beat) * PPQ),
          Math.max(1, Math.round(durationBeats * PPQ)),
          velocity,
          channel
        )
      );
      index += 1;
    }
  }
  return notes;
}

export function ruleNotesToMidiEvents(
  notes: readonly RuleNote[],
  channel: number,
  velocityScale = 1
): MidiNoteEvent[] {
  return notes.map((entry, index) =>
    midiNote(
      `r${index}`,
      entry.pitch,
      Math.round(entry.time * 4 * PPQ),
      Math.max(1, Math.round(entry.duration * 4 * PPQ)),
      clamp(entry.velocity * velocityScale, 0.18, 0.98) * 127,
      channel
    )
  );
}

export function tileNotesToBars(notes: readonly MidiNoteEvent[], bars: number): MidiNoteEvent[] {
  const spanTicks = barsToTicks(bars);
  if (spanTicks <= 0) {
    return [...notes];
  }
  const loopEnd = Math.max(...notes.map((note) => note.startTick + note.durationTicks), 1);
  const tiled: MidiNoteEvent[] = [];
  let copy = 0;
  for (let offset = 0; offset < spanTicks; offset += loopEnd) {
    for (const note of notes) {
      const startTick = note.startTick + offset;
      if (startTick >= spanTicks) {
        continue;
      }
      tiled.push({
        ...note,
        id: `t${copy}`,
        startTick,
        durationTicks: Math.min(note.durationTicks, spanTicks - startTick)
      });
      copy += 1;
    }
  }
  return tiled;
}

export function qualityOk(notes: readonly MidiNoteEvent[], bars: number, isDrums = false): boolean {
  if (notes.length === 0) {
    return false;
  }
  const minNotes = isDrums ? 4 : 2;
  if (notes.length < minNotes) {
    return false;
  }
  const density = notes.length / Math.max(1, bars);
  if (density < 0.5 || density > 48) {
    return false;
  }
  return notes.every(
    (entry) =>
      entry.pitch >= 0 &&
      entry.pitch <= 127 &&
      entry.durationTicks > 0 &&
      entry.startTick >= 0 &&
      entry.velocity >= 1 &&
      entry.velocity <= 127
  );
}
