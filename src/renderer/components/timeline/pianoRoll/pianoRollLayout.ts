import { midiToY, PIANO_MIDI_MAX, PIANO_MIDI_MIN, quantizeStartTickToGrid } from '@common/midiViewLayout';
import type { MidiNoteEvent } from '@common/types';

/** Vertical zoom stops: 50% … 200% → row pixels. 100% = 24px. */
export const VERTICAL_ZOOM_PCTS = [50, 75, 100, 125, 150, 200] as const;
export const VERTICAL_ZOOM_ROW_PX = [12, 18, 24, 30, 36, 48] as const;
export const DEFAULT_VERTICAL_ZOOM_PCT = 100;
export const RESIZE_HANDLE_PX = 12;
export const MIN_NOTE_BODY_HIT_PX = 12;
export const VISUAL_NOTE_MIN_PX = 4;
export const FRAME_PAD_SEMITONES = 8;

/** New-note placement uses 16ths (or finer) so a coarse 1/2 snap does not pin clicks to cell edges. */
export function notePlacementSnapBars(moveSnapBars: number, sixteenthBars: number): number {
  if (!(moveSnapBars > 0)) {
    return 0;
  }
  const fine = sixteenthBars > 0 ? sixteenthBars : moveSnapBars;
  return Math.min(moveSnapBars, fine);
}

/** Move snap matches the arrangement: grid off (`snapBars <= 0`) or Alt leaves the raw tick. */
export function snapMoveStartTick(
  rawTick: number,
  snapBars: number,
  beatsPerBar: number,
  alt = false
): number {
  if (alt || !(snapBars > 0)) {
    return rawTick;
  }
  return quantizeStartTickToGrid(rawTick, snapBars, beatsPerBar);
}

export function duplicateNoteStartTick(
  note: Pick<MidiNoteEvent, 'startTick' | 'durationTicks'>,
  maxStartTick: number
): number {
  return Math.min(maxStartTick, Math.max(0, note.startTick + note.durationTicks));
}

export type VerticalZoomPct = (typeof VERTICAL_ZOOM_PCTS)[number];

export function rowHeightForZoomPct(pct: number): number {
  const idx = VERTICAL_ZOOM_PCTS.indexOf(pct as VerticalZoomPct);
  if (idx >= 0) {
    return VERTICAL_ZOOM_ROW_PX[idx] ?? 24;
  }
  let nearest: VerticalZoomPct = 100;
  let best = Infinity;
  for (const step of VERTICAL_ZOOM_PCTS) {
    const d = Math.abs(step - pct);
    if (d < best) {
      best = d;
      nearest = step;
    }
  }
  return rowHeightForZoomPct(nearest);
}

export function nextVerticalZoomPct(pct: number, direction: 1 | -1): VerticalZoomPct {
  let idx = VERTICAL_ZOOM_PCTS.indexOf(pct as VerticalZoomPct);
  if (idx < 0) {
    let nearest = 0;
    let best = Infinity;
    for (let i = 0; i < VERTICAL_ZOOM_PCTS.length; i++) {
      const d = Math.abs(VERTICAL_ZOOM_PCTS[i]! - pct);
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    idx = nearest;
  }
  const next = Math.max(0, Math.min(VERTICAL_ZOOM_PCTS.length - 1, idx + direction));
  return VERTICAL_ZOOM_PCTS[next]!;
}

export function documentHeightPx(rowHeight: number): number {
  return (PIANO_MIDI_MAX - PIANO_MIDI_MIN + 1) * rowHeight;
}

/**
 * ScrollTop that frames audible pitches in the viewport. Empty pitch list → C4 (60) centered.
 * Does not mutate notes.
 */
export function frameNotesScrollTop(options: {
  pitches: number[];
  rowHeight: number;
  viewportHeight: number;
  padSemitones?: number;
}): number {
  const rowHeight = Math.max(1, options.rowHeight);
  const viewportHeight = Math.max(1, options.viewportHeight);
  const pad = options.padSemitones ?? FRAME_PAD_SEMITONES;
  const maxScroll = Math.max(0, documentHeightPx(rowHeight) - viewportHeight);

  let lo: number;
  let hi: number;
  if (options.pitches.length === 0) {
    lo = 60;
    hi = 60;
  } else {
    lo = Math.min(...options.pitches);
    hi = Math.max(...options.pitches);
  }
  lo = Math.max(PIANO_MIDI_MIN, lo - pad);
  hi = Math.min(PIANO_MIDI_MAX, hi + pad);

  const topY = midiToY(hi, rowHeight);
  const bottomY = midiToY(lo, rowHeight) + rowHeight;
  const rangeH = bottomY - topY;
  if (rangeH <= viewportHeight) {
    const midY = (topY + bottomY) / 2;
    return Math.max(0, Math.min(maxScroll, midY - viewportHeight / 2));
  }
  return Math.max(0, Math.min(maxScroll, topY - rowHeight));
}

export interface NoteHitGeometry {
  visualLeft: number;
  visualWidth: number;
  bodyLeft: number;
  bodyWidth: number;
  leftHandleLeft: number;
  rightHandleLeft: number;
  handleWidth: number;
}

/** Visual width stays small; handles sit outside tiny notes so resize wins over body. */
export function noteHitGeometry(visualLeft: number, durationWidthPx: number): NoteHitGeometry {
  const visualWidth = Math.max(VISUAL_NOTE_MIN_PX, durationWidthPx);
  const handleWidth = RESIZE_HANDLE_PX;
  if (visualWidth >= handleWidth * 2 + 8) {
    return {
      visualLeft,
      visualWidth,
      bodyLeft: visualLeft + handleWidth,
      bodyWidth: visualWidth - handleWidth * 2,
      leftHandleLeft: visualLeft,
      rightHandleLeft: visualLeft + visualWidth - handleWidth,
      handleWidth
    };
  }
  const bodyWidth = Math.max(MIN_NOTE_BODY_HIT_PX, visualWidth);
  return {
    visualLeft,
    visualWidth,
    bodyLeft: visualLeft,
    bodyWidth,
    leftHandleLeft: visualLeft - handleWidth,
    rightHandleLeft: visualLeft + visualWidth,
    handleWidth
  };
}

export function snapDurationForResize(
  nextDurationTicks: number,
  originalDurationTicks: number,
  gridTicks: number,
  alt: boolean
): number {
  const dur = Math.max(1, Math.round(nextDurationTicks));
  if (alt || gridTicks <= 1) {
    return dur;
  }
  if (originalDurationTicks < gridTicks && dur <= originalDurationTicks) {
    return dur;
  }
  if (dur < originalDurationTicks) {
    const floored = Math.max(1, Math.floor(dur / gridTicks) * gridTicks);
    if (floored >= originalDurationTicks) {
      return Math.max(1, originalDurationTicks - gridTicks);
    }
    return floored;
  }
  if (dur > originalDurationTicks) {
    return Math.max(1, Math.ceil(dur / gridTicks) * gridTicks);
  }
  return Math.max(1, originalDurationTicks);
}

export function resizeNoteRight(options: {
  startTick: number;
  durationTicks: number;
  deltaTicks: number;
  clipLengthTicks: number;
  gridTicks: number;
  alt: boolean;
}): { startTick: number; durationTicks: number } {
  const startTick = options.startTick;
  const maxDur = Math.max(1, options.clipLengthTicks - startTick);
  const raw = options.durationTicks + options.deltaTicks;
  const snapped = snapDurationForResize(raw, options.durationTicks, options.gridTicks, options.alt);
  const durationTicks = Math.min(maxDur, Math.max(1, snapped));
  return { startTick, durationTicks };
}

export function resizeNoteLeft(options: {
  startTick: number;
  durationTicks: number;
  deltaTicks: number;
  clipLengthTicks: number;
  gridTicks: number;
  alt: boolean;
  quantizeStart: (tick: number) => number;
}): { startTick: number; durationTicks: number } {
  const endTick = options.startTick + options.durationTicks;
  let start = options.startTick + options.deltaTicks;
  start = Math.max(0, Math.min(start, endTick - 1));
  if (!options.alt) {
    start = options.quantizeStart(start);
    start = Math.max(0, Math.min(start, endTick - 1));
  }
  let durationTicks = endTick - start;
  durationTicks = snapDurationForResize(durationTicks, options.durationTicks, options.gridTicks, options.alt);
  start = endTick - durationTicks;
  start = Math.max(0, start);
  durationTicks = Math.max(1, Math.min(endTick - start, options.clipLengthTicks - start));
  return { startTick: start, durationTicks };
}

export function pitchesFromNotes(notes: Pick<MidiNoteEvent, 'pitch'>[]): number[] {
  return notes.map((n) => n.pitch).filter((p) => Number.isFinite(p));
}
