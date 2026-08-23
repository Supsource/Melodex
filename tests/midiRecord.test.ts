import { describe, expect, it } from 'vitest';

import {
  assembleRecordedNotes,
  gridBarsToStepTicks,
  mergeRecordedNotes,
  secondsToTicks
} from '../src/common/midiRecord';

describe('midiRecord', () => {
  it('converts seconds to ticks at 120 BPM', () => {
    expect(secondsToTicks(0.5, 120)).toBe(480);
  });

  it('assembles on/off pairs and quantizes', () => {
    const notes = assembleRecordedNotes(
      [
        { type: 'on', pitch: 60, velocity: 100, timeSeconds: 0.01 },
        { type: 'off', pitch: 60, velocity: 0, timeSeconds: 0.48 }
      ],
      120,
      { quantizeStepTicks: 240, quantizeStrength: 1 }
    );
    expect(notes).toHaveLength(1);
    expect(notes[0]?.pitch).toBe(60);
    expect(notes[0]?.startTick).toBe(0);
    expect(notes[0]?.durationTicks).toBeGreaterThan(0);
  });

  it('closes hanging notes and merges takes', () => {
    const a = assembleRecordedNotes([{ type: 'on', pitch: 64, velocity: 90, timeSeconds: 0 }], 120);
    const b = assembleRecordedNotes(
      [
        { type: 'on', pitch: 67, velocity: 80, timeSeconds: 0.25 },
        { type: 'off', pitch: 67, velocity: 0, timeSeconds: 0.5 }
      ],
      120
    );
    const merged = mergeRecordedNotes(a, b);
    expect(merged).toHaveLength(2);
    expect(gridBarsToStepTicks(0.25, 4)).toBe(480);
  });
});
