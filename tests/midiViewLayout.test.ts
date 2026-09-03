import { describe, expect, it } from 'vitest';

import {
  MIDI_PPQ,
  barsToTick,
  midiToY,
  pitchToNoteName,
  quantizeDurationTicksToGrid,
  quantizeStartTickToGrid,
  quantizeStartTimeToGridTicks,
  tickToBars,
  tickToX,
  xToTick,
  yToMidi
} from '../src/common/midiViewLayout';

describe('midiViewLayout', () => {
  it('pitchToNoteName matches sharp spelling', () => {
    expect(pitchToNoteName(60)).toBe('C4');
    expect(pitchToNoteName(66)).toBe('F#4');
  });

  it('barsToTick and tickToBars round-trip at 4/4', () => {
    const b = 4;
    expect(barsToTick(1, b)).toBe(1 * b * MIDI_PPQ);
    expect(tickToBars(1920, b)).toBeCloseTo(1, 8);
  });

  it('quantizeStartTimeToGridTicks snaps to nearest grid step', () => {
    const beatsPerBar = 4;
    const snapBars = 0.25; // quarter-bar in 4/4 = quarter note
    const q = quantizeStartTimeToGridTicks(1.09, snapBars, beatsPerBar);
    expect(q).toBeCloseTo(1, 5);
    const q2 = quantizeStartTimeToGridTicks(1.13, snapBars, beatsPerBar);
    expect(q2).toBeCloseTo(1.25, 5);
  });

  it('quantizeStartTickToGrid snaps PPQ ticks', () => {
    const beatsPerBar = 4;
    const snapBars = 0.25;
    const gridTicks = snapBars * beatsPerBar * MIDI_PPQ;
    expect(quantizeStartTickToGrid(Math.round(1.09 * gridTicks), snapBars, beatsPerBar)).toBe(Math.round(1 * gridTicks));
  });

  it('quantizeDurationTicksToGrid enforces minimum grid length', () => {
    const beatsPerBar = 4;
    const snapBars = 0.25;
    expect(quantizeDurationTicksToGrid(10, snapBars, beatsPerBar)).toBeGreaterThanOrEqual(
      snapBars * beatsPerBar * MIDI_PPQ
    );
  });

  it('midiToY / yToMidi and tickToX / xToTick round-trip', () => {
    expect(yToMidi(midiToY(60))).toBe(60);
    expect(yToMidi(midiToY(0))).toBe(0);
    expect(yToMidi(midiToY(127))).toBe(127);
    const px = 200;
    expect(xToTick(tickToX(1920, px, 4), px, 4)).toBeCloseTo(1920, 5);
    expect(xToTick(tickToX(1440, px, 3), px, 3)).toBeCloseTo(1440, 5);
  });
});
