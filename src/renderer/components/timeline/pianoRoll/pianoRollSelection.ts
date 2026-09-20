import { durationToWidth, tickToBars } from '@common/midiViewLayout';
import type { MidiNoteEvent } from '@common/types';

import { midiRowTop, noteLeftPx } from './pianoRollCoords';
import { noteHitGeometry } from './pianoRollLayout';

export interface MarqueeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function normalizeMarquee(a: { x: number; y: number }, b: { x: number; y: number }): MarqueeRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

const CLICK_DRAG_THRESHOLD_PX = 3;

/** Select tool: empty click clears (or ignores if additive); drag marquees. Never creates notes. */
export function emptyGridSelectReleaseAction(
  rect: Pick<MarqueeRect, 'w' | 'h'>,
  additive: boolean
): 'clear' | 'marquee' | 'ignore' {
  const isClick = rect.w < CLICK_DRAG_THRESHOLD_PX && rect.h < CLICK_DRAG_THRESHOLD_PX;
  if (!isClick) {
    return 'marquee';
  }
  if (additive) {
    return 'ignore';
  }
  return 'clear';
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
    const left = noteLeftPx(note.startTick, pixelsPerBar, beatsPerBar);
    const top = midiRowTop(note.pitch, rowHeight) + 1;
    const visualW = Math.max(4, durationToWidth(tickToBars(note.durationTicks, beatsPerBar), pixelsPerBar));
    const hit = noteHitGeometry(left, visualW);
    const hitLeft = Math.min(hit.leftHandleLeft, hit.bodyLeft);
    const hitRight = Math.max(hit.rightHandleLeft + hit.handleWidth, hit.bodyLeft + hit.bodyWidth);
    const h = rowHeight - 2;
    if (intersects(hitLeft, top, hitRight - hitLeft, h, marquee.x, marquee.y, marquee.w, marquee.h)) {
      ids.push(note.id);
    }
  }
  return ids;
}
