import {
  PIANO_MIDI_MAX,
  PIANO_MIDI_MIN,
  midiToY,
  tickToX,
  xToTick,
  yToMidi
} from '@common/midiViewLayout';

export function clampMidi(pitch: number): number {
  return Math.max(PIANO_MIDI_MIN, Math.min(PIANO_MIDI_MAX, Math.round(pitch)));
}

export function pointerToMidi(localY: number, rowHeight: number): number {
  const midi = yToMidi(localY, rowHeight, PIANO_MIDI_MAX);
  return clampMidi(midi);
}

export function midiRowTop(midi: number, rowHeight: number): number {
  return midiToY(clampMidi(midi), rowHeight, PIANO_MIDI_MAX);
}

export function pointerToStartTick(
  localX: number,
  pixelsPerBar: number,
  beatsPerBar: number
): number {
  return Math.max(0, xToTick(localX, pixelsPerBar, beatsPerBar));
}

/** Pointer delta in CSS pixels → ticks (negative when dragging left). */
export function pointerDeltaToTicks(
  deltaX: number,
  pixelsPerBar: number,
  beatsPerBar: number
): number {
  return xToTick(deltaX, pixelsPerBar, beatsPerBar);
}

export function noteLeftPx(
  startTick: number,
  pixelsPerBar: number,
  beatsPerBar: number
): number {
  return tickToX(startTick, pixelsPerBar, beatsPerBar);
}
