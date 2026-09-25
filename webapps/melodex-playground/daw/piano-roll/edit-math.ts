import {
  MIDI_PPQ,
  PIANO_MIDI_MAX,
  PIANO_MIDI_MIN,
  quantizeDurationTicksToGrid,
  quantizeStartTickToGrid,
  xToTick,
  yToMidi,
} from "../../../../src/common/midiViewLayout";

import { gridStepBars, type GridSize } from "@/daw/math/timeline-math";

export const DEFAULT_NOTE_VELOCITY = 92;
export const RESIZE_HANDLE_PX = 8;

export function clampMidiPitch(pitch: number): number {
  return Math.max(PIANO_MIDI_MIN, Math.min(PIANO_MIDI_MAX, Math.round(pitch)));
}

export function pointerToMidi(localY: number, rowHeight: number): number {
  return clampMidiPitch(yToMidi(localY, rowHeight, PIANO_MIDI_MAX));
}

export function pointerToStartTick(localX: number, pixelsPerBar: number, beatsPerBar: number): number {
  return Math.max(0, xToTick(localX, pixelsPerBar, beatsPerBar));
}

export function pointerDeltaToTicks(deltaX: number, pixelsPerBar: number, beatsPerBar: number): number {
  return xToTick(deltaX, pixelsPerBar, beatsPerBar);
}

export function snapBarsForGrid(gridSize: GridSize): number | null {
  return gridStepBars(gridSize);
}

export function gridTicksFor(gridSize: GridSize, beatsPerBar: number): number {
  const snapBars = snapBarsForGrid(gridSize) ?? 0.0625;
  const bpb = beatsPerBar > 0 ? beatsPerBar : 4;
  return Math.max(1, Math.round(snapBars * bpb * MIDI_PPQ));
}

export function snapStartTick(startTick: number, gridSize: GridSize, beatsPerBar: number): number {
  const raw = Math.max(0, startTick);
  const snapBars = snapBarsForGrid(gridSize);
  if (snapBars == null || snapBars <= 0) {
    return raw;
  }
  return Math.max(0, quantizeStartTickToGrid(raw, snapBars, beatsPerBar));
}

export function snapDurationTicks(durationTicks: number, gridSize: GridSize, beatsPerBar: number): number {
  const snapBars = snapBarsForGrid(gridSize);
  if (snapBars == null || snapBars <= 0) {
    return Math.max(1, Math.round(durationTicks));
  }
  return quantizeDurationTicksToGrid(durationTicks, snapBars, beatsPerBar);
}

export function clampStartTick(startTick: number, durationTicks: number, clipLengthTicks: number): number {
  const duration = Math.max(1, durationTicks);
  const maxStart = Math.max(0, clipLengthTicks - duration);
  return Math.max(0, Math.min(maxStart, startTick));
}

export function clampDurationTicks(durationTicks: number, startTick: number, clipLengthTicks: number, minTicks: number): number {
  const minDur = Math.max(1, minTicks);
  const maxDur = Math.max(1, clipLengthTicks - Math.max(0, startTick));
  return Math.min(maxDur, Math.max(minDur, durationTicks));
}

export function newNoteId(): string {
  return crypto.randomUUID().slice(0, 16);
}
