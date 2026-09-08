import { describe, expect, it } from 'vitest';

import { barsToTicks, ticksToBars, ticksToSeconds, splitMidiNoteAtTick } from './clips';
import { PPQ } from './types';

describe('clips PPQ conversion helpers', () => {
  it('barsToTicks maps boundary bar lengths (4/4, PPQ 480)', () => {
    expect(barsToTicks(0)).toBe(0);
    expect(barsToTicks(1)).toBe(4 * PPQ);
    expect(barsToTicks(0.5)).toBe(2 * PPQ);
    expect(barsToTicks(0.25)).toBe(PPQ);
  });

  it('ticksToBars inverts barsToTicks for representable values', () => {
    expect(ticksToBars(0)).toBe(0);
    expect(ticksToBars(4 * PPQ)).toBe(1);
    expect(ticksToBars(2 * PPQ)).toBe(0.5);
  });

  it('maps 3/4 bars with explicit beatsPerBar', () => {
    expect(barsToTicks(1, PPQ, 3)).toBe(3 * PPQ);
    expect(ticksToBars(3 * PPQ, PPQ, 3)).toBe(1);
  });

  it('ticksToSeconds at 120 BPM (quarter = 0.5s)', () => {
    const bpm = 120;
    expect(ticksToSeconds(0, bpm)).toBe(0);
    expect(ticksToSeconds(PPQ, bpm)).toBeCloseTo(0.5, 8);
    expect(ticksToSeconds(4 * PPQ, bpm)).toBeCloseTo(2, 8);
    expect(ticksToSeconds(Math.round(0.5 * 4 * PPQ), bpm)).toBeCloseTo(1, 8);
  });

  it('ticksToSeconds at 180 BPM (quarter = 1/3s)', () => {
    const bpm = 180;
    expect(ticksToSeconds(0, bpm)).toBe(0);
    expect(ticksToSeconds(PPQ, bpm)).toBeCloseTo(1 / 3, 8);
    expect(ticksToSeconds(4 * PPQ, bpm)).toBeCloseTo(4 / 3, 8);
    expect(ticksToSeconds(Math.round(0.5 * 4 * PPQ), bpm)).toBeCloseTo(2 / 3, 8);
  });

  it('splitMidiNoteAtTick splits clip-relative notes', () => {
    const note = {
      id: 'n1',
      pitch: 60,
      startTick: 0,
      durationTicks: 480,
      velocity: 90,
      channel: 0
    };
    const parts = splitMidiNoteAtTick(note, 240);
    expect(parts).not.toBeNull();
    expect(parts![0].durationTicks).toBe(240);
    expect(parts![1].startTick).toBe(240);
    expect(parts![1].durationTicks).toBe(240);
    expect(parts![1].id).not.toBe(note.id);
    expect(splitMidiNoteAtTick(note, 0)).toBeNull();
    expect(splitMidiNoteAtTick(note, 480)).toBeNull();
  });
});
