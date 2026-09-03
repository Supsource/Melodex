import { describe, expect, it } from 'vitest';

import {
  applyAiQuantizeStrength,
  blendQuantizeTime,
  parseBeatsPerBar,
  quantizeMidiNotesWithStrength,
  sixteenthStepInBars
} from '../src/common/midiQuantize';
import type { MidiNoteEvent } from '../src/common/types';

function note(time: number): MidiNoteEvent {
  return {
    id: 'n1',
    pitch: 'C4',
    midi: 60,
    time,
    duration: 0.25,
    velocity: 0.8
  };
}

describe('midiQuantize', () => {
  it('parseBeatsPerBar reads numerator', () => {
    expect(parseBeatsPerBar('4/4')).toBe(4);
    expect(parseBeatsPerBar('3/4')).toBe(3);
    expect(parseBeatsPerBar(undefined)).toBe(4);
  });

  it('sixteenthStepInBars scales with beats per bar', () => {
    expect(sixteenthStepInBars(4)).toBeCloseTo(1 / 16, 8);
    expect(sixteenthStepInBars(3)).toBeCloseTo(1 / 12, 8);
  });

  it('blendQuantizeTime interpolates toward grid', () => {
    const step = 0.25;
    const t = 1.1;
    const q100 = blendQuantizeTime(t, step, 1);
    expect(q100).toBeCloseTo(1, 5);
    const q0 = blendQuantizeTime(t, step, 0);
    expect(q0).toBe(t);
    const q70 = blendQuantizeTime(t, step, 0.7);
    expect(q70).toBeLessThan(t);
    expect(q70).toBeGreaterThan(q100 - 1e-6);
  });

  it('applyAiQuantizeStrength moves note partway to sixteenth grid (4/4)', () => {
    const step = 1 / 16;
    const raw = 1 + step * 0.4;
    const notes = [note(raw)];
    const out = applyAiQuantizeStrength(notes, 4, 0.7);
    expect(out[0].time).not.toBe(raw);
    expect(out[0].time).toBeLessThan(raw);
    expect(out[0].time).toBeGreaterThanOrEqual(1);
  });

  it('quantizeMidiNotesWithStrength 0 leaves ticks, 1 snaps', () => {
    const notes: MidiNoteEvent[] = [
      {
        id: 'a',
        pitch: 60,
        startTick: 100,
        durationTicks: 200,
        velocity: 90,
        channel: 0
      }
    ];
    const none = quantizeMidiNotesWithStrength(notes, null, 480, 0);
    expect(none[0]?.startTick).toBe(100);
    const full = quantizeMidiNotesWithStrength(notes, null, 480, 1);
    expect(full[0]?.startTick).toBe(0);
  });
});
