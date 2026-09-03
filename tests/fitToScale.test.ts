import { describe, expect, it } from 'vitest';

import { fitPitchToScale } from '../src/music/harmonicContext';

describe('fitPitchToScale', () => {
  it('leaves in-scale C major pitches unchanged', () => {
    expect(fitPitchToScale(60, 'C', 'major')).toBe(60);
    expect(fitPitchToScale(64, 'C', 'major')).toBe(64);
  });

  it('moves one semitone outside C major to the nearest in-scale pitch', () => {
    expect(fitPitchToScale(61, 'C', 'major')).toBe(60);
  });

  it('breaks equidistant ties toward tonic class then lower MIDI', () => {
    expect(fitPitchToScale(63, 'C', 'major')).toBe(62);
  });

  it('clamps MIDI 0 and 127 within 0–127 and scale membership', () => {
    expect(fitPitchToScale(0, 'C', 'major')).toBe(0);
    expect(fitPitchToScale(127, 'C', 'major')).toBe(127);
  });

  it('fits A minor', () => {
    expect(fitPitchToScale(61, 'A', 'minor')).toBe(60);
  });

  it('stays in the same octave neighborhood at C4/C5 boundary', () => {
    expect(fitPitchToScale(72, 'C', 'major')).toBe(72);
    expect(fitPitchToScale(73, 'C', 'major')).toBe(72);
  });
});
