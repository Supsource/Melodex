import { describe, expect, it } from 'vitest';
import {
  buildHarmonicRhythmTimeline,
  chordStepIndexAtTime,
  createSectionHarmony,
  getChordAtTime,
  scaleChordRhythmForSlots,
  toPlaybackSnapshot
} from '../src/music/sectionHarmony';

describe('scaleChordRhythmForSlots', () => {
  it('halfs durations when slotsPerBar is 2', () => {
    expect(scaleChordRhythmForSlots([1, 0.5], 2)).toEqual([0.5, 0.25]);
  });

  it('returns a copy unchanged for slotsPerBar 1', () => {
    const base = [1, 2] as const;
    const scaled = scaleChordRhythmForSlots(base, 1);
    expect(scaled).toEqual([1, 2]);
    expect(scaled).not.toBe(base);
  });
});

describe('buildHarmonicRhythmTimeline', () => {
  it('alternates chords by harmonic step rhythm', () => {
    const chords = ['Am7', 'D7'];
    const tl = buildHarmonicRhythmTimeline(chords, [1], 3, 'Cm7');
    expect(tl.map((s) => s.symbol)).toEqual(['Am7', 'D7', 'Am7']);
    expect(tl.map((s) => s.harmonicStepIndex)).toEqual([0, 1, 2]);
    expect(tl.map((s) => s.startBarInSection)).toEqual([0, 1, 2]);
  });

  it('uses tonic fallback for empty chord entries', () => {
    const tl = buildHarmonicRhythmTimeline(['', 'Gm7'], [1], 2, 'Cm7');
    expect(tl[0]?.symbol).toBe('Cm7');
    expect(tl[1]?.symbol).toBe('Gm7');
  });
});

describe('getChordAtTime + chordStepIndexAtTime', () => {
  const harmony = createSectionHarmony({
    chords: ['C', 'F', 'G'],
    tonicFallback: 'C',
    slotsPerBar: 1,
    sectionAnchorBar: 7,
    sectionLengthBars: 4,
    baseChordRhythmBars: [0.5, 0.5]
  });

  it('resolves midway through dual-slot bar', () => {
    expect(getChordAtTime(7 + 0.24, harmony)).toBe('C');
    expect(getChordAtTime(7 + 0.51, harmony)).toBe('F');
  });

  it('wraps inside section span', () => {
    expect(getChordAtTime(7 + 3.49, harmony)).toBeDefined();
    expect(chordStepIndexAtTime(7 + 100, harmony)).toBeGreaterThanOrEqual(0);
  });
});

describe('toPlaybackSnapshot', () => {
  it('includes progressionBase separately from transformed chords', () => {
    const h = createSectionHarmony({
      chords: ['D7'],
      tonicFallback: 'C',
      slotsPerBar: 1,
      sectionAnchorBar: 0,
      sectionLengthBars: 2,
      baseChordRhythmBars: [1]
    });
    const snap = toPlaybackSnapshot('s1', h, 'verse', 1, 2, ['Am7', 'Dm7']);
    expect(snap.progressionBase).toEqual(['Am7', 'Dm7']);
    expect(snap.chords).toEqual(['D7']);
  });
});
