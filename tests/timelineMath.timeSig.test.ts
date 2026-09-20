import { describe, expect, it } from 'vitest';

import {
  adaptiveGridCellsPerBar,
  BEATS_PER_BAR,
  PX_PER_BEAT,
  barToX,
  clipLeftPx,
  clipResizeFromMusicalPointer,
  clipWidthPx,
  computeLibraryMidiDropPlacement,
  formatMusicalRulerLabel,
  gridStepBars,
  gridStepTicks,
  musicalRulerMarks,
  parseTimeSignature,
  pixelsPerBar,
  projectBeatsPerBar,
  snapMusicalBar,
  timelineContentClientXToBarPosition,
  ticksPerBar,
  totalTimelineWidth,
  xToBar,
  xToBarPosition
} from '../src/renderer/components/timeline/timelineMath';
import type { MusicProject } from '../src/common/types';

const baseProject = (ts: string): MusicProject =>
  ({
    id: 'p1',
    name: 'T',
    bpm: 120,
    key: 'C',
    timeSignature: ts,
    tracks: [],
    metadata: {},
    durationBars: 16
  }) as MusicProject;

describe('timelineMath time signature', () => {
  it('projectBeatsPerBar parses project', () => {
    expect(projectBeatsPerBar(baseProject('3/4'))).toBe(3);
    expect(projectBeatsPerBar(baseProject('4/4'))).toBe(4);
  });

  it('totalTimelineWidth scales bar width with beats per bar', () => {
    const p3 = baseProject('3/4');
    const p4 = baseProject('4/4');
    const w3 = totalTimelineWidth(p3, 1, 8);
    const w4 = totalTimelineWidth(p4, 1, 8);
    expect(w4 / w3).toBeCloseTo(4 / 3, 5);
  });

  it('xToBar respects beatsPerBar', () => {
    const zoom = 1;
    const xFullBar = 40 * 6; // 6 beats at 3/4 mis-aligned test: one bar = 3 beats * 40px
    const bar = xToBar(xFullBar, zoom, 3);
    expect(bar).toBe(3);
    const xMid = 40 * 5.5;
    const pos = xToBarPosition(xMid, zoom, 3);
    expect(pos).toBeCloseTo(5.5 / 3 + 1, 5);
    expect(xToBar(0, zoom, BEATS_PER_BAR)).toBe(1);
  });

  it('round-trips musical position through pixels', () => {
    for (const zoom of [0.5, 1, 2, 8, 16]) {
      for (const bpb of [3, 4, 6]) {
        for (const bar of [1, 1.25, 2, 5, 9.5]) {
          const x = barToX(bar, zoom, bpb);
          expect(xToBarPosition(x, zoom, bpb)).toBeCloseTo(bar, 10);
        }
      }
    }
  });

  it('maps clicks on scrolled timeline content without double-counting scrollLeft', () => {
    const zoom = 1;
    const beatsPerBar = 4;
    const contentLeftAfterScroll = -320;
    const clickedBar = 12;
    const clientX = contentLeftAfterScroll + barToX(clickedBar, zoom, beatsPerBar);

    expect(timelineContentClientXToBarPosition({
      clientX,
      boundsLeft: contentLeftAfterScroll,
      zoomLevel: zoom,
      beatsPerBar
    })).toBeCloseTo(clickedBar, 8);
  });

  it('spaces 4/4 beats by PX_PER_BEAT at any zoom', () => {
    const zoom = 2.5;
    const bpb = 4;
    const beatXs = [1, 2, 3, 4, 5].map((beat) => barToX(1 + (beat - 1) / bpb, zoom, bpb));
    for (let i = 1; i < beatXs.length; i += 1) {
      expect(beatXs[i]! - beatXs[i - 1]!).toBeCloseTo(PX_PER_BEAT * zoom, 8);
    }
  });

  it('uses 3 beats per bar in 3/4', () => {
    expect(pixelsPerBar(1, 3)).toBe(3 * PX_PER_BEAT);
    expect(barToX(2, 1, 3)).toBe(3 * PX_PER_BEAT);
  });

  it('uses 6 pulses per bar in 6/8', () => {
    const ts = parseTimeSignature('6/8');
    expect(ts.beatsPerBar).toBe(6);
    expect(ts.beatUnit).toBe(8);
    expect(pixelsPerBar(1, ts.beatsPerBar)).toBe(6 * PX_PER_BEAT);
    expect(ticksPerBar(ts.beatsPerBar, ts.beatUnit)).toBe(1440);
  });

  it('does not change musical clip geometry when zoom changes', () => {
    const start = 5;
    const length = 2;
    const z1 = clipLeftPx(start, 1, 4);
    const z2 = clipLeftPx(start, 2, 4);
    expect(z2 / z1).toBeCloseTo(2, 8);
    expect(clipWidthPx(length, 8, 4) / clipWidthPx(length, 2, 4)).toBeCloseTo(4, 8);
  });
});

describe('musical snap and ruler labels', () => {
  it('snaps 4/4 1/4 through 1/32 and triplets in ticks', () => {
    expect(snapMusicalBar(1.1, '1/4', 4, 4)).toBeCloseTo(1, 8);
    expect(snapMusicalBar(1.2, '1/4', 4, 4)).toBeCloseTo(1.25, 8);
    expect(snapMusicalBar(1.08, '1/8', 4, 4)).toBeCloseTo(1.125, 8);
    expect(snapMusicalBar(1.04, '1/16', 4, 4)).toBeCloseTo(1.0625, 8);
    expect(gridStepBars('1/32', 4, 4)).toBeCloseTo(1 / 32, 8);
    expect(snapMusicalBar(1 + 1 / 32 / 2 + 0.0001, '1/32', 4, 4)).toBeCloseTo(1 + 1 / 32, 8);
    expect(gridStepTicks('1/16T', 4, 4)).toBe(80);
    expect(gridStepTicks('1/32T', 4, 4)).toBe(40);
    expect(snapMusicalBar(1.04, 'off', 4, 4)).toBeCloseTo(1.04, 8);
  });

  it('converts 1/4 note to one third of a 3/4 bar', () => {
    expect(gridStepBars('1/4', 3, 4)).toBeCloseTo(1 / 3, 8);
  });

  it('splits arrangement grid cells 1 → 2 → 4 as zoom increases', () => {
    expect(adaptiveGridCellsPerBar(40)).toBe(1);
    expect(adaptiveGridCellsPerBar(80)).toBe(2);
    expect(adaptiveGridCellsPerBar(160)).toBe(4);
    expect(adaptiveGridCellsPerBar(320)).toBe(8);

    const zoomedOut = musicalRulerMarks({ startBar: 1, endBar: 2 }, 0.25, 4);
    expect(zoomedOut.some((m) => m.kind === 'beat' || m.kind === 'sub')).toBe(false);

    const half = musicalRulerMarks({ startBar: 1, endBar: 1 }, 0.5, 4);
    expect(half.some((m) => m.kind === 'beat')).toBe(false);
    expect(half.filter((m) => m.kind === 'sub')).toHaveLength(1);

    const defaultZoom = musicalRulerMarks({ startBar: 1, endBar: 1 }, 1, 4);
    expect(defaultZoom.filter((m) => m.kind === 'beat')).toHaveLength(3);
  });

  it('never labels bars with wall-clock MM:SS', () => {
    const marks = musicalRulerMarks({ startBar: 1, endBar: 8 }, 1, 4);
    const texts = marks.map((m) => m.label).filter((t): t is string => Boolean(t));
    expect(texts.some((t) => t.includes(':'))).toBe(false);
    expect(formatMusicalRulerLabel(2, 4, 'barNumber')).toBe('2');
    expect(formatMusicalRulerLabel(2, 4, 'bbt')).toBe('002.1.1');
    expect(formatMusicalRulerLabel(2, 4, 'barNumber')).not.toBe('2:02');
    expect(formatMusicalRulerLabel(2, 4, 'barNumber')).not.toBe('0:02');
  });

  it('resizes from musical pointer with min duration and no negative length', () => {
    const origin = { originStart: 4, originLength: 4, minStart: 1, maxEnd: 16, minLength: 0.25 };
    const right = clipResizeFromMusicalPointer({
      ...origin,
      edge: 'end',
      pointerBar: 8
    });
    expect(right.startBar).toBe(4);
    expect(right.lengthBars).toBe(4);

    const rightOut = clipResizeFromMusicalPointer({
      ...origin,
      edge: 'end',
      pointerBar: 6
    });
    expect(rightOut).toEqual({ startBar: 4, lengthBars: 2 });

    const left = clipResizeFromMusicalPointer({
      ...origin,
      edge: 'start',
      pointerBar: 5
    });
    expect(left.startBar).toBe(5);
    expect(left.lengthBars).toBe(3);

    const tooSmall = clipResizeFromMusicalPointer({
      ...origin,
      edge: 'end',
      pointerBar: 4.01,
      minLength: 0.25
    });
    expect(tooSmall.lengthBars).toBeCloseTo(0.25, 8);
    expect(tooSmall.startBar).toBe(4);
  });

  it('resize result is identical at two zoom levels for the same musical pointer', () => {
    const pointerBar = snapMusicalBar(xToBarPosition(barToX(6.2, 1, 4), 1, 4), '1/4', 4, 4);
    const pointerBarZ = snapMusicalBar(xToBarPosition(barToX(6.2, 8, 4), 8, 4), '1/4', 4, 4);
    expect(pointerBarZ).toBeCloseTo(pointerBar, 8);
    const a = clipResizeFromMusicalPointer({
      edge: 'end',
      originStart: 4,
      originLength: 4,
      pointerBar,
      minStart: 1,
      maxEnd: 32,
      minLength: 0.25
    });
    const b = clipResizeFromMusicalPointer({
      edge: 'end',
      originStart: 4,
      originLength: 4,
      pointerBar: pointerBarZ,
      minStart: 1,
      maxEnd: 32,
      minLength: 0.25
    });
    expect(a).toEqual(b);
  });

  it('library MIDI ghost placement matches drop bar for the same pointer fixture', () => {
    const fixture = {
      clientX: 200,
      clientY: 140,
      boundsLeft: 40,
      boundsTop: 20,
      scrollLeft: 80,
      scrollTop: 0,
      zoomLevel: 2,
      beatsPerBar: 4,
      beatUnit: 4,
      gridSize: '1/4' as const,
      altKey: false,
      hasTracks: true,
      trackCount: 3
    };
    const ghost = computeLibraryMidiDropPlacement(fixture);
    const drop = computeLibraryMidiDropPlacement(fixture);
    expect(ghost).toEqual(drop);
    expect(ghost.barStart).toBeGreaterThanOrEqual(1);
    expect(ghost.trackIndex).toBe(0);
  });

  it('library MIDI drop on a track lane uses that lane, below the last lane creates a new track', () => {
    const base = {
      clientX: 200,
      boundsLeft: 40,
      boundsTop: 20,
      scrollLeft: 0,
      scrollTop: 0,
      zoomLevel: 2,
      beatsPerBar: 4,
      beatUnit: 4,
      gridSize: '1/4' as const,
      altKey: false,
      hasTracks: true,
      trackCount: 3
    };
    const onSecondLane = computeLibraryMidiDropPlacement({
      ...base,
      clientY: 20 + 56 + 72 + 10
    });
    expect(onSecondLane.trackIndex).toBe(1);
    const belowLanes = computeLibraryMidiDropPlacement({
      ...base,
      clientY: 20 + 56 + 72 * 3 + 10
    });
    expect(belowLanes.trackIndex).toBeNull();
  });
});
