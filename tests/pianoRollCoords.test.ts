import { describe, expect, it } from 'vitest';

import { MIDI_PPQ, midiToY, pitchToNoteName, quantizeStartTickToGrid, tickToX, xToTick, yToMidi } from '../src/common/midiViewLayout';
import { pointerToMidi, pointerToStartTick } from '../src/renderer/components/timeline/pianoRoll/pianoRollCoords';

describe('piano roll coordinates', () => {
  it('maps C4 MIDI 60 to Y and back', () => {
    const y = midiToY(60);
    expect(yToMidi(y)).toBe(60);
    expect(pitchToNoteName(60)).toBe('C4');
    expect(pointerToMidi(y, 14)).toBe(60);
  });

  it('round-trips C4 at 12, 18, 24, 30, 36, and 48px rows', () => {
    for (const rh of [12, 18, 24, 30, 36, 48]) {
      const y = midiToY(60, rh);
      expect(yToMidi(y, rh)).toBe(60);
      expect(pointerToMidi(y, rh)).toBe(60);
    }
  });

  it('round-trips ticks and X in 4/4 and 3/4', () => {
    const px = 160;
    for (const bpb of [4, 3]) {
      const tick = MIDI_PPQ; // one quarter note
      const x = tickToX(tick, px, bpb);
      expect(xToTick(x, px, bpb)).toBeCloseTo(tick, 6);
      expect(pointerToStartTick(x, px, bpb)).toBeCloseTo(tick, 6);
    }
  });

  it('snaps a mid-16th click to the 1/16 grid, not a 1/2 bar edge', () => {
    const sixteenth = 0.0625;
    const raw = MIDI_PPQ / 2;
    expect(quantizeStartTickToGrid(raw, sixteenth, 4)).toBe(raw);
  });
});
