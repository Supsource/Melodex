import { describe, expect, it } from 'vitest';
import { deterministicUnit } from '../src/musicEngine/grooveHumanizer';
import { generateMelody } from '../src/music/melodyEngine';
import {
  getActiveChordAtTime,
  getChordTones,
  getScalePitchClasses,
  parseProjectKey,
  pickMelodicPitchForTime,
  resolvePitchToChordRole
} from '../src/music/harmonicContext';

function findSeed(prefix: string, predicate: (seed: string) => boolean): string {
  for (let index = 0; index < 200; index += 1) {
    const seed = `${prefix}:${index}`;
    if (predicate(seed)) {
      return seed;
    }
  }

  throw new Error(`Unable to find matching seed for ${prefix}`);
}

describe('harmonicContext', () => {
  it('returns the active chord for a bar-based melody time', () => {
    const progression = ['Am7', 'Fmaj7', 'Cmaj7', 'G7'];

    expect(getActiveChordAtTime(progression, 0, 1)).toBe('Am7');
    expect(getActiveChordAtTime(progression, 1.1, 1)).toBe('Fmaj7');
    expect(getActiveChordAtTime(progression, 3.9, 1)).toBe('G7');
    expect(getActiveChordAtTime(progression, 4.2, 1)).toBe('Am7');
  });

  it('parses chord tones as pitch classes', () => {
    expect(getChordTones('Am7', 'A', true)).toEqual([9, 0, 4, 7]);
    expect(getChordTones('Cmaj7', 'C', false)).toEqual([0, 4, 7, 11]);
  });

  it('prefers chord tones on strong beats', () => {
    const key = parseProjectKey('A Minor');
    const scalePitchClasses = getScalePitchClasses(key.tonic, key.isMinor ? 'minor' : 'major');
    const seed = findSeed('strong-beat', (candidate) => deterministicUnit(`${candidate}:tone-source`) < 0.8);
    const pitch = pickMelodicPitchForTime({
      chordProgression: ['Am7', 'Fmaj7', 'Cmaj7', 'G7'],
      time: 1,
      previousPitch: 69,
      scalePitchClasses,
      tonic: key.tonic,
      isMinor: key.isMinor,
      seed
    });

    const chordTones = getChordTones('Fmaj7', key.tonic, key.isMinor);
    expect(chordTones).toContain(pitch % 12);
  });

  it('keeps passing tones diatonic on weak beats', () => {
    const key = parseProjectKey('A Minor');
    const scalePitchClasses = getScalePitchClasses(key.tonic, key.isMinor ? 'minor' : 'major');
    const seed = findSeed('weak-beat', (candidate) => deterministicUnit(`${candidate}:tone-source`) >= 0.3);
    const pitch = pickMelodicPitchForTime({
      chordProgression: ['Am7', 'Fmaj7', 'Cmaj7', 'G7'],
      time: 1.5,
      previousPitch: 69,
      scalePitchClasses,
      tonic: key.tonic,
      isMinor: key.isMinor,
      seed
    });

    expect(scalePitchClasses).toContain(pitch % 12);
  });

  it('resolves phrase endings to the root or third of the active chord', () => {
    const resolvedPitch = resolvePitchToChordRole(71, ['Am7', 'Fmaj7', 'Cmaj7', 'G7'], 3.999, 'A', true, 'resolve-test');
    const resolutionClasses = getChordTones('G7', 'A', true);

    expect([resolutionClasses[0], resolutionClasses[1]]).toContain(resolvedPitch % 12);
  });
});

describe('generateMelody harmony', () => {
  it('is deterministic, stays in range, and resolves the section ending', () => {
    const params = {
      key: 'A',
      scale: 'minor' as const,
      chords: ['Am7', 'Fmaj7', 'Cmaj7', 'G7'],
      bars: 8,
      mood: 'chill' as const,
      density: 'medium' as const,
      token: 'melody-harmony-test',
      sectionType: 'verse'
    };

    const first = generateMelody(params);
    const second = generateMelody(params);

    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(0);

    first.forEach((note) => {
      expect(note.pitch).toBeGreaterThanOrEqual(60);
      expect(note.pitch).toBeLessThanOrEqual(84);
    });

    const lastNote = first[first.length - 1];
    expect(lastNote).toBeDefined();

    const endingChord = getActiveChordAtTime(params.chords, params.bars - 0.001, 1);
    const endingChordTones = getChordTones(endingChord, 'A', true);
    expect([endingChordTones[0], endingChordTones[1]]).toContain((lastNote?.pitch ?? 0) % 12);
  });
});
