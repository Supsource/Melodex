import { describe, expect, it } from 'vitest';

import { compilePhrase, compilePhraseForSection } from '../../src/core-music/composer/compile';
import { composerScoreForSections } from '../../src/core-music/composer/fixture';
import type { ComposerPhrase } from '../../src/core-music/composer/types';

const TWO_BAR: ComposerPhrase = { notation: 'g4 bb4 d5 c5', bars: 2 };

describe('composer compiler', () => {
  it('uses phrase.bars as the implicit cell window, not the section', () => {
    const cell = compilePhrase(TWO_BAR, 'melody', { sectionId: 'verse-0' });
    expect(cell.valid).toBe(true);
    expect(cell.durationBeats).toBe(8);
    expect(cell.notes.map((note) => note.pitch)).toEqual([67, 70, 74, 72]);
    expect(cell.notes.map((note) => note.startBeat)).toEqual([0, 2, 4, 6]);
    expect(cell.notes.every((note) => note.startBeat + note.duration <= 8 + 1e-6)).toBe(true);
  });

  it('does not stretch a 2-bar phrase across an 8-bar section when repeat is omitted', () => {
    const compiled = compilePhraseForSection(TWO_BAR, 8, 'melody', { sectionId: 'verse-0' });
    expect(compiled.valid).toBe(true);
    expect(compiled.durationBeats).toBe(8);
    expect(compiled.notes.every((note) => note.startBeat < 8)).toBe(true);
    expect(compiled.notes.every((note) => note.startBeat + note.duration <= 8 + 1e-6)).toBe(true);
    expect(Math.max(...compiled.notes.map((note) => note.startBeat))).toBeLessThan(8);
  });

  it('tiles with repeat fill without stretching the cell', () => {
    const compiled = compilePhraseForSection(
      { ...TWO_BAR, repeat: 'fill' },
      8,
      'melody',
      { sectionId: 'verse-0' },
    );
    expect(compiled.valid).toBe(true);
    expect(compiled.durationBeats).toBe(32);
    expect(compiled.notes).toHaveLength(16);
    expect(compiled.notes.filter((note) => note.pitch === 67).map((note) => note.startBeat)).toEqual([0, 8, 16, 24]);
  });

  it('keeps explicit durations inside the cell and rejects overflow', () => {
    const ok = compilePhrase({ notation: 'g4:1 bb4:1 d5:1 c5:1', bars: 1 }, 'melody');
    expect(ok.valid).toBe(true);
    expect(ok.durationBeats).toBe(4);

    const overflow = compilePhrase({ notation: 'g4:4 bb4:4', bars: 1 }, 'melody');
    expect(overflow.valid).toBe(false);
    expect(overflow.notes).toHaveLength(0);
  });

  it('compiles chords and drums without chord-tone snapping', () => {
    const chords = compilePhrase({ notation: '[g3,bb3,d4]:4', bars: 1 }, 'chords');
    expect(chords.notes.map((note) => note.pitch).sort((a, b) => a - b)).toEqual([55, 58, 62]);

    const passing = compilePhrase({ notation: 'g4 a4 bb4', bars: 1 }, 'melody');
    expect(passing.valid).toBe(true);
    expect(passing.notes.map((note) => note.pitch)).toEqual([67, 69, 70]);

    const drums = compilePhrase({ notation: 'bd [~ sd]', bars: 1 }, 'drums');
    expect(drums.valid).toBe(true);
    expect(drums.notes.map((note) => note.pitch)).toEqual([36, 38]);
  });

  it('applies deterministic octave variation on later repeats', () => {
    const compiled = compilePhraseForSection(
      { notation: 'c4', bars: 1, repeat: 2, variation: { octaveShift: 12 } },
      8,
      'melody',
      { sectionId: 'verse-0' },
    );
    expect(compiled.notes.map((note) => note.pitch)).toEqual([60, 72]);
    expect(compiled.notes.map((note) => note.startBeat)).toEqual([0, 4]);
  });

  it('looks up repeated section ids independently', () => {
    const score = composerScoreForSections([
      { id: 'verse-0', name: 'verse', order: 0, melody: 'c4 e4 g4 c5' },
      { id: 'chorus-0', name: 'chorus', order: 1, melody: 'g4 bb4 d5 g5' },
      { id: 'verse-1', name: 'verse', order: 2, melody: 'd4 f4 a4 d5' },
      { id: 'chorus-1', name: 'chorus', order: 3, melody: 'bb4 d5 f5 bb5' },
    ]);
    const verse0 = compilePhraseForSection(score.sections[0]!.tracks.melody!, 8, 'melody', { sectionId: 'verse-0' });
    const verse1 = compilePhraseForSection(score.sections[2]!.tracks.melody!, 8, 'melody', { sectionId: 'verse-1' });
    expect(verse0.notes[0]?.pitch).toBe(60);
    expect(verse1.notes[0]?.pitch).toBe(62);
    expect(verse0.notes[0]?.pitch).not.toBe(verse1.notes[0]?.pitch);
  });
});
