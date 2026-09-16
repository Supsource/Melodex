import { describe, expect, it } from 'vitest';

import { parsePhrase } from '../../src/core-music/composer/parse';
import { parseComposerScore, parseComposerPhrase } from '../../src/core-music/composer/schema';
import { parseNoteToken } from '../../src/core-music/composer/pitch';
import { DRUM_MIDI } from '../../src/core-music/composer/drums';

describe('composer parser', () => {
  it('parses sequential pitches and rests', () => {
    const result = parsePhrase('g4 bb4 ~ d5');
    expect(result.valid).toBe(true);
    expect(result.explicit).toBe(false);
    expect(result.events.map((event) => event.kind)).toEqual(['hit', 'hit', 'rest', 'hit']);
  });

  it('parses explicit durations and token repeats', () => {
    const result = parsePhrase('g4:1 bb4:0.5 ~:0.5 d5:2');
    expect(result.valid).toBe(true);
    expect(result.explicit).toBe(true);
    expect(result.events[0]).toMatchObject({ kind: 'hit', duration: 1 });
  });

  it('parses chords vs nested groups', () => {
    const chord = parsePhrase('[g3,bb3,d4]:2');
    expect(chord.valid).toBe(true);
    expect(chord.events[0]?.kind).toBe('chord');

    const group = parsePhrase('bd [~ sd]');
    expect(group.valid).toBe(true);
    expect(group.events[1]?.kind).toBe('group');
  });

  it('maps drum names to GrooveEngine GM pitches', () => {
    const result = parsePhrase('bd sd hh oh');
    expect(result.valid).toBe(true);
    const midis = result.events.filter((event) => event.kind === 'hit').map((event) => event.kind === 'hit' ? event.pitch.midi : 0);
    expect(midis).toEqual([DRUM_MIDI.bd, DRUM_MIDI.sd, DRUM_MIDI.hh, DRUM_MIDI.oh]);
  });

  it('rejects Strudel/JS and unknown tokens', () => {
    expect(parsePhrase('note("c4")').valid).toBe(false);
    expect(parsePhrase('c4.lpf(800)').valid).toBe(false);
    expect(parsePhrase('eval(1)').valid).toBe(false);
    expect(parsePhrase('q9 zz').valid).toBe(false);
    expect(parsePhrase('').valid).toBe(false);
  });

  it('parses scientific pitch c4 as MIDI 60', () => {
    expect(parseNoteToken('c4')).toBe(60);
    expect(parseNoteToken('g4')).toBe(67);
    expect(parseNoteToken('bb4')).toBe(70);
    expect(parseNoteToken('c9')).toBeNull();
  });

  it('validates ComposerScore with Zod', () => {
    const ok = parseComposerScore({
      version: 1,
      tempo: 82,
      key: 'G minor',
      sections: [{
        id: 'verse-0',
        name: 'verse',
        order: 0,
        tracks: {
          melody: { notation: 'g4 bb4', bars: 2 },
        },
      }],
    });
    expect(ok?.sections[0]?.id).toBe('verse-0');
    expect(parseComposerPhrase({ notation: 'g4', bars: 0 })).toBeNull();
    expect(parseComposerScore({ version: 2, tempo: 82, key: 'G', sections: [] })).toBeNull();
  });
});
