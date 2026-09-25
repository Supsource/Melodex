import { describe, expect, it } from 'vitest';

import { MIDI_PPQ, midiToY, quantizeStartTickToGrid, yToMidi } from '../src/common/midiViewLayout';
import type { MidiNoteEvent } from '../src/common/types';
import { pointerDeltaToTicks, pointerToMidi } from '../src/renderer/components/timeline/pianoRoll/pianoRollCoords';
import {
  DEFAULT_VERTICAL_ZOOM_PCT,
  FRAME_PAD_SEMITONES,
  PIANO_HZOOM_MAX,
  PIANO_HZOOM_MIN,
  RESIZE_HANDLE_PX,
  VERTICAL_ZOOM_PCTS,
  VERTICAL_ZOOM_ROW_PX,
  VISUAL_NOTE_MIN_PX,
  duplicateNoteStartTick,
  frameNotesScrollTop,
  noteHitGeometry,
  notePlacementSnapBars,
  adaptiveGridCellsPerBar,
  adaptivePlacementSnapBars,
  pianoRollRulerMarks,
  pitchesFromNotes,
  resizeNoteLeft,
  resizeNoteRight,
  rowHeightForZoomPct,
  scrollLeftAfterZoom,
  scrollTopPreservingMidiCenter,
  snapMoveStartTick,
  steppedPianoHorizontalZoom
} from '../src/renderer/components/timeline/pianoRoll/pianoRollLayout';
import { gridStepBars } from '../src/renderer/components/timeline/timelineMath';

describe('piano roll UX helpers', () => {
  it('maps every vertical zoom stop to the locked row heights', () => {
    expect(DEFAULT_VERTICAL_ZOOM_PCT).toBe(100);
    expect(rowHeightForZoomPct(100)).toBe(24);
    VERTICAL_ZOOM_PCTS.forEach((pct, i) => {
      expect(rowHeightForZoomPct(pct)).toBe(VERTICAL_ZOOM_ROW_PX[i]);
    });
  });

  it('round-trips C4 at every row height 12–48', () => {
    for (const rh of VERTICAL_ZOOM_ROW_PX) {
      const y = midiToY(60, rh);
      expect(yToMidi(y, rh)).toBe(60);
      expect(pointerToMidi(y, rh)).toBe(60);
      expect(pointerToMidi(y + rh / 2 - 0.1, rh)).toBe(60);
    }
  });

  it('frames empty clips at C4 and C3–E5 with pad', () => {
    const rh = 24;
    const viewport = 400;
    const empty = frameNotesScrollTop({ pitches: [], rowHeight: rh, viewportHeight: viewport });
    const c4 = frameNotesScrollTop({ pitches: [60], rowHeight: rh, viewportHeight: viewport, padSemitones: 0 });
    expect(empty).toBe(
      frameNotesScrollTop({ pitches: [60], rowHeight: rh, viewportHeight: viewport })
    );
    expect(c4).not.toBeNaN();

    const c3 = 48;
    const e5 = 76;
    const framed = frameNotesScrollTop({
      pitches: [c3, e5],
      rowHeight: rh,
      viewportHeight: viewport
    });
    const topY = midiToY(Math.min(127, e5 + FRAME_PAD_SEMITONES), rh);
    expect(framed).toBeGreaterThanOrEqual(0);
    expect(framed).toBeLessThanOrEqual(topY + 1);
  });

  it('puts handles outside tiny notes while keeping a 12px body', () => {
    const left = 80;
    const hit = noteHitGeometry(left, 3);
    expect(hit.visualWidth).toBe(VISUAL_NOTE_MIN_PX);
    expect(hit.handleWidth).toBe(RESIZE_HANDLE_PX);
    expect(hit.leftHandleLeft).toBe(left - RESIZE_HANDLE_PX);
    expect(hit.rightHandleLeft).toBe(left + hit.visualWidth);
    expect(hit.bodyWidth).toBeGreaterThanOrEqual(12);
    expect(hit.leftHandleLeft + hit.handleWidth).toBeLessThanOrEqual(hit.bodyLeft + 0.01);
  });

  it('resizes right keeping start and clamps to clip end', () => {
    const start = 0;
    const grown = resizeNoteRight({
      startTick: start,
      durationTicks: 120,
      deltaTicks: 200,
      clipLengthTicks: 480,
      gridTicks: 1,
      alt: true
    });
    expect(grown.startTick).toBe(0);
    expect(grown.durationTicks).toBe(320);

    const clamped = resizeNoteRight({
      startTick: 400,
      durationTicks: 40,
      deltaTicks: 400,
      clipLengthTicks: 480,
      gridTicks: 1,
      alt: true
    });
    expect(clamped.startTick).toBe(400);
    expect(clamped.durationTicks).toBe(80);
  });

  it('resizes left keeping the end tick', () => {
    const start = 240;
    const duration = 240;
    const next = resizeNoteLeft({
      startTick: start,
      durationTicks: duration,
      deltaTicks: 60,
      clipLengthTicks: 1920,
      gridTicks: 1,
      alt: true,
      quantizeStart: (t) => t
    });
    expect(next.startTick + next.durationTicks).toBe(start + duration);
    expect(next.startTick).toBe(300);
  });

  it('does not snap a short note up to a coarse grid when shrinking', () => {
    const sixteenth = MIDI_PPQ / 4;
    const quarter = MIDI_PPQ;
    const shrunk = resizeNoteRight({
      startTick: 0,
      durationTicks: sixteenth,
      deltaTicks: -20,
      clipLengthTicks: 1920,
      gridTicks: quarter,
      alt: false
    });
    expect(shrunk.durationTicks).toBeLessThan(sixteenth);
    expect(shrunk.durationTicks).toBeGreaterThanOrEqual(1);
    expect(shrunk.durationTicks).not.toBe(quarter);
  });

  it('shortens a long note on a small left drag instead of rounding back to the original length', () => {
    const quarter = MIDI_PPQ;
    const twoBars = MIDI_PPQ * 4 * 2;
    const shrunk = resizeNoteRight({
      startTick: 0,
      durationTicks: twoBars,
      deltaTicks: -80,
      clipLengthTicks: twoBars,
      gridTicks: quarter,
      alt: false
    });
    expect(shrunk.durationTicks).toBe(twoBars - quarter);
  });

  it('allows signed pixel deltas so left-edge drag can shorten', () => {
    const pxPerBar = 160;
    expect(pointerDeltaToTicks(-40, pxPerBar, 4)).toBeLessThan(0);
    expect(pointerDeltaToTicks(40, pxPerBar, 4)).toBeGreaterThan(0);
  });

  it('vertical zoom mapping does not mutate MIDI', () => {
    const notes: MidiNoteEvent[] = [
      { id: 'a', pitch: 60, startTick: 0, durationTicks: 120, velocity: 100, channel: 0 }
    ];
    const snapshot = structuredClone(notes);
    for (const pct of VERTICAL_ZOOM_PCTS) {
      rowHeightForZoomPct(pct);
    }
    expect(notes).toEqual(snapshot);
    expect(pitchesFromNotes(notes)).toEqual([60]);
  });

  it('uses the user snap for new-note placement, including 1/2', () => {
    const moveBars = gridStepBars('1/2', 4, 4);
    const sixteenthBars = gridStepBars('1/16', 4, 4);
    const placeBars = notePlacementSnapBars(moveBars, sixteenthBars);
    expect(placeBars).toBe(moveBars);
    const midHalfNote = 480;
    expect(quantizeStartTickToGrid(midHalfNote, placeBars, 4)).toBe(960);
  });

  it('snaps 1/4 and 1/16 placement to that grid, not a hidden 16th on coarse snap', () => {
    const quarter = gridStepBars('1/4', 4, 4);
    const sixteenth = gridStepBars('1/16', 4, 4);
    expect(notePlacementSnapBars(quarter, sixteenth)).toBe(quarter);
    expect(quantizeStartTickToGrid(MIDI_PPQ / 2, quarter, 4)).toBe(MIDI_PPQ);
    expect(quantizeStartTickToGrid(MIDI_PPQ / 2, sixteenth, 4)).toBe(MIDI_PPQ / 2);
  });

  it('does not snap moves when the grid is off', () => {
    const raw = 333;
    expect(snapMoveStartTick(raw, 0, 4)).toBe(raw);
    expect(snapMoveStartTick(raw, -1, 4)).toBe(raw);
    expect(snapMoveStartTick(raw, 0.25, 4, true)).toBe(raw);
    expect(snapMoveStartTick(raw, 0.25, 4)).not.toBe(raw);
  });

  it('resizes using the same user snap as move and draw', () => {
    const sixteenthBars = gridStepBars('1/16', 4, 4);
    const quarterBars = gridStepBars('1/4', 4, 4);
    const sixteenthTicks = notePlacementSnapBars(sixteenthBars) * 4 * MIDI_PPQ;
    const quarterTicks = notePlacementSnapBars(quarterBars) * 4 * MIDI_PPQ;
    const args = {
      startTick: 0,
      durationTicks: 480,
      deltaTicks: 200,
      clipLengthTicks: 7680,
      alt: false
    };
    const sixteenths = resizeNoteRight({ ...args, gridTicks: sixteenthTicks });
    const quarters = resizeNoteRight({ ...args, gridTicks: quarterTicks });
    expect(sixteenths.durationTicks).toBe(720);
    expect(quarters.durationTicks).toBe(960);
  });

  it('clamps duplicate start ticks like paste', () => {
    expect(duplicateNoteStartTick({ startTick: 0, durationTicks: 240 }, 1919)).toBe(240);
    expect(duplicateNoteStartTick({ startTick: 1800, durationTicks: 240 }, 1919)).toBe(1919);
  });

  it('steps horizontal zoom across the arrangement range without a frame-scroll', () => {
    expect(PIANO_HZOOM_MIN).toBe(0.25);
    expect(PIANO_HZOOM_MAX).toBe(16);
    expect(steppedPianoHorizontalZoom(1, 1)).toBe(1.25);
    expect(steppedPianoHorizontalZoom(16, 1)).toBe(16);
    expect(steppedPianoHorizontalZoom(0.25, -1)).toBe(0.25);
  });

  it('keeps the pointed-at beat under the cursor after a horizontal zoom', () => {
    const next = scrollLeftAfterZoom({
      contentX: 320,
      viewportOffsetX: 80,
      oldPixelsPerBar: 160,
      newPixelsPerBar: 320
    });
    expect(next).toBe(320 * 2 - 80);
  });

  it('preserves the MIDI at viewport center when row height changes', () => {
    const oldRh = 24;
    const newRh = 48;
    const viewportHeight = 400;
    const scrollTop = 1200;
    const next = scrollTopPreservingMidiCenter({
      scrollTop,
      viewportHeight,
      oldRowHeight: oldRh,
      newRowHeight: newRh
    });
    const midi = 127 - (scrollTop + viewportHeight / 2) / oldRh;
    const newCenter = (127 - midi) * newRh;
    expect(next).toBeCloseTo(newCenter - viewportHeight / 2, 8);
  });

  it('labels clip-local ruler bars with arrangement bar numbers', () => {
    const marks = pianoRollRulerMarks({
      clipLenBars: 4,
      pixelsPerBar: 160,
      beatsPerBar: 4,
      clipStartBar: 7
    });
    const bars = marks.filter((m) => m.kind === 'bar' && m.label);
    expect(bars[0]?.label).toBe('7');
    expect(bars[1]?.label).toBe('8');
    expect(marks.some((m) => m.kind === 'beat')).toBe(true);
  });

  it('snaps to the visible zoom cells, never finer than the user snap', () => {
    const sixteenth = gridStepBars('1/16', 4, 4);
    const quarter = gridStepBars('1/4', 4, 4);
    expect(adaptivePlacementSnapBars(0, 40)).toBe(0);
    expect(adaptivePlacementSnapBars(sixteenth, 40)).toBe(1);
    expect(adaptivePlacementSnapBars(sixteenth, 80)).toBe(0.5);
    expect(adaptivePlacementSnapBars(sixteenth, 160)).toBe(0.25);
    expect(adaptivePlacementSnapBars(quarter, 640)).toBe(quarter);
  });

  it('splits each time cell in half as you zoom (1 → 2 → 4)', () => {
    expect(adaptiveGridCellsPerBar(40)).toBe(1);
    expect(adaptiveGridCellsPerBar(80)).toBe(2);
    expect(adaptiveGridCellsPerBar(160)).toBe(4);
    expect(adaptiveGridCellsPerBar(320)).toBe(8);
    expect(adaptiveGridCellsPerBar(640)).toBe(16);

    const wide = pianoRollRulerMarks({
      clipLenBars: 1,
      pixelsPerBar: 40,
      beatsPerBar: 4,
      clipStartBar: 1
    });
    expect(wide.filter((m) => m.kind !== 'bar')).toHaveLength(0);

    const mid = pianoRollRulerMarks({
      clipLenBars: 1,
      pixelsPerBar: 80,
      beatsPerBar: 4,
      clipStartBar: 1
    });
    expect(mid.some((m) => m.kind === 'beat')).toBe(false);
    expect(mid.filter((m) => m.kind === 'sub')).toHaveLength(1);

    const tight = pianoRollRulerMarks({
      clipLenBars: 1,
      pixelsPerBar: 160,
      beatsPerBar: 4,
      clipStartBar: 1
    });
    expect(tight.filter((m) => m.kind === 'beat')).toHaveLength(3);
  });
});
