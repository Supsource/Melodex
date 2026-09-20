import { midiToY, PIANO_MIDI_MAX, tickToX } from "../../../../src/common/midiViewLayout";
import type { MidiNoteEvent } from "../../../../src/common/types";

export type MarqueeRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

export function normalizeMarquee(a: { x: number; y: number }, b: { x: number; y: number }): MarqueeRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

const CLICK_DRAG_THRESHOLD_PX = 3;

export function emptyGridSelectReleaseAction(
  rect: Pick<MarqueeRect, "w" | "h">,
  additive: boolean
): "create" | "marquee" | "ignore" {
  const isClick = rect.w < CLICK_DRAG_THRESHOLD_PX && rect.h < CLICK_DRAG_THRESHOLD_PX;
  if (!isClick) {
    return "marquee";
  }
  if (additive) {
    return "ignore";
  }
  return "create";
}

function intersects(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export function noteIdsInMarquee(
  notes: MidiNoteEvent[],
  marquee: MarqueeRect,
  pixelsPerBar: number,
  beatsPerBar: number,
  rowHeight: number
): string[] {
  if (marquee.w < 2 && marquee.h < 2) {
    return [];
  }
  const ids: string[] = [];
  for (const note of notes) {
    const left = tickToX(note.startTick, pixelsPerBar, beatsPerBar);
    const top = midiToY(note.pitch, rowHeight, PIANO_MIDI_MAX);
    const width = Math.max(4, tickToX(note.durationTicks, pixelsPerBar, beatsPerBar));
    const height = rowHeight - 1;
    if (intersects(left, top, width, height, marquee.x, marquee.y, marquee.w, marquee.h)) {
      ids.push(note.id);
    }
  }
  return ids;
}
