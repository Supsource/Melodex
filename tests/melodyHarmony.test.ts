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
import {
  applyHookToPhrase,
  generateCallPhrase,
  generateHook,
  generateResponsePhrase,
  getPhrases,
  type MotifConfig
} from '../src/music/motifEngine';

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

describe('phrase intelligence', () => {
  const phraseConfig: MotifConfig = {
    key: 'A',
    scale: 'minor',
    chordProgression: ['Am7', 'Fmaj7', 'Cmaj7', 'G7'],
    bars: 2,
    density: 'medium',
    octaveRange: [4, 6],
    token: 'phrase-intelligence-test'
  };

  it('segments sections into 2-bar phrases', () => {
    expect(getPhrases(0, 4)).toEqual([
      { start: 0, length: 2 },
      { start: 2, length: 2 }
    ]);

    expect(getPhrases(0, 8)).toEqual([
      { start: 0, length: 2 },
      { start: 2, length: 2 },
      { start: 4, length: 2 },
      { start: 6, length: 2 }
    ]);
  });

  it('generates deterministic call phrases', () => {
    const context = {
      config: phraseConfig,
      phrase: { start: 0, length: 2 },
      phraseIndex: 0,
      sectionType: 'verse' as const,
      variationLevel: 0.3
    };

    const first = generateCallPhrase(context);
    const second = generateCallPhrase(context);

    expect(first).toEqual(second);
    expect(first.notes.length).toBeGreaterThan(0);
  });

  it('creates related-but-different response phrases', () => {
    const phrase = { start: 2, length: 2 };
    const callPhrase = generateCallPhrase({
      config: phraseConfig,
      phrase: { start: 0, length: 2 },
      phraseIndex: 0,
      sectionType: 'verse',
      variationLevel: 0.3
    });
    const response = generateResponsePhrase(callPhrase, 'response-test-seed', phraseConfig, phrase);

    expect(response.notes.length).toBe(callPhrase.notes.length);
    expect(response.notes).not.toEqual(callPhrase.notes);

    response.notes.forEach((note) => {
      expect(note.pitch).toBeGreaterThanOrEqual(60);
      expect(note.pitch).toBeLessThanOrEqual(84);
    });
  });

  it('reuses a single chorus hook across phrases', () => {
    const hook = generateHook('chorus-hook-seed');
    const timing = [0, 1, 2, 3];
    const first = applyHookToPhrase(hook, 69, timing, phraseConfig, { start: 0, length: 2 }, 'hook-phrase-a');
    const second = applyHookToPhrase(hook, 69, timing, phraseConfig, { start: 2, length: 2 }, 'hook-phrase-b');

    expect(hook).toEqual(generateHook('chorus-hook-seed'));
    expect(first.notes).toHaveLength(hook.length);
    expect(second.notes).toHaveLength(hook.length);
    expect(first.rhythm).toEqual(second.rhythm);
  });
});
