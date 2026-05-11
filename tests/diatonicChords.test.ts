import { describe, expect, it } from 'vitest';

import { getDiatonicChords, matchRomanToDegree, voiceCloseChordMidis } from '../src/musicTheory/diatonicChords';

describe('getDiatonicChords', () => {
  it('C major: I is Cmaj and IV is Fmaj', () => {
    const ch = getDiatonicChords('C', 'major');
    expect(ch[0]?.symbol).toMatch(/Cmaj/);
    expect(ch[0]?.roman).toBe('I');
    expect(ch[3]?.symbol).toMatch(/Fmaj/);
    expect(ch[4]?.symbolWith7).toMatch(/G7/);
    expect(ch[6]?.roman).toBe('vii°');
    expect(ch[6]?.symbol).toMatch(/B.*dim/);
  });

  it('A minor: i is Am', () => {
    const ch = getDiatonicChords('A', 'minor');
    expect(ch[0]?.roman).toBe('i');
    expect(ch[0]?.symbol).toMatch(/Am/);
  });
});

describe('voiceCloseChordMidis', () => {
  it('stacks third and fifth above root', () => {
    const midis = voiceCloseChordMidis(0, 4, 7, null, 60);
    expect(midis).toEqual([60, 64, 67]);
  });
});

describe('matchRomanToDegree', () => {
  it('maps V in major', () => {
    expect(matchRomanToDegree('V', 'major')).toBe(4);
  });
});
