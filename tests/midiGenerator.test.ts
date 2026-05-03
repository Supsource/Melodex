import { describe, expect, it } from 'vitest';

import type { MidiClip, MidiNoteEvent } from '../src/common/types';
import type { Mood } from '../src/music/moodEngine';
import { LOFI_CONFIG, type GenreConfig } from '../src/musicEngine/genreEngine';
import {
  clampGeneratedClipsNoteRange,
  generateGmCatalogBassNotes,
  generateGmCatalogBrassNotes,
  generateGmCatalogGuitarNotes,
  generateGmCatalogPianoKeysNotes,
  generateGmCatalogStringsNotes,
  generateGmCatalogSynthLeadNotes,
  generateGmCatalogSynthPadNotes,
  generateGmDrumKitNotes,
  gmCatalogFamilyForProgram,
  parseKey
} from '../src/services/midiGenerator';

/** GM drum lane map we use in generators (pitch = MIDI note on channel 10). */
const GM_DRUM_PITCHES = new Set([36, 38, 42, 46, 49, 51]);

function approxMidiVelocity(velocity01: number): number {
  return Math.round(velocity01 * 127);
}

type TestGenState = {
  style: import('../src/common/types').MusicStyle;
  mood: 'chill' | 'focused' | 'emotional' | 'energetic';
  emotionMood: Mood;
  harmonicStyle: 'standard' | 'jazzy';
  intensity: number;
  noteDensity: number;
  drumComplexity: number;
  octaveShift: number;
  registerHint: 'low' | 'mid' | 'high';
  recipe: Record<string, unknown>;
  bpm: number;
  beatsPerBar: number;
  genre: GenreConfig;
};

function testState(partial: Partial<TestGenState> = {}): TestGenState & { musicalIntent?: undefined } {
  return {
    style: 'lofi',
    mood: 'chill',
    emotionMood: 'chill',
    harmonicStyle: 'standard',
    intensity: 0.75,
    noteDensity: 0.55,
    drumComplexity: 0.62,
    octaveShift: 0,
    registerHint: 'mid',
    recipe: {},
    bpm: 120,
    beatsPerBar: 4,
    genre: { ...LOFI_CONFIG },
    ...partial
  };
}

function sectionVerse4Bars(): { id: string; section: 'verse'; barStart: number; barLength: number } {
  return { id: 's1', section: 'verse', barStart: 1, barLength: 4 };
}

describe('gmCatalogFamilyForProgram', () => {
  it('maps GM program ranges to catalog families', () => {
    expect(gmCatalogFamilyForProgram(0, 'piano')).toBe('piano_keys');
    expect(gmCatalogFamilyForProgram(33, 'bass')).toBe('bass');
    expect(gmCatalogFamilyForProgram(25, 'guitar')).toBe('guitar');
    expect(gmCatalogFamilyForProgram(48, 'strings')).toBe('strings_ensemble');
    expect(gmCatalogFamilyForProgram(57, 'lead')).toBe('brass');
    expect(gmCatalogFamilyForProgram(82, 'synth_lead')).toBe('synth_lead');
    expect(gmCatalogFamilyForProgram(90, 'pads')).toBe('synth_pad');
    expect(gmCatalogFamilyForProgram(40, 'drums')).toBeNull();
  });
});

describe('generateGmCatalogBassNotes', () => {
  it('stays below MIDI 55 and never voices chords at one onset', () => {
    const notes = generateGmCatalogBassNotes(
      sectionVerse4Bars(),
      testState() as never,
      parseKey('A minor'),
      ['Am7', 'Dm7']
    );
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      expect(n.midi).toBeGreaterThanOrEqual(21);
      expect(n.midi).toBeLessThan(55);
    }

    const byOnset = new Map<number, Set<number>>();
    for (const n of notes) {
      const k = Math.round(n.time * 10_000) / 10_000;
      if (!byOnset.has(k)) byOnset.set(k, new Set());
      byOnset.get(k)!.add(n.midi);
    }
    for (const mids of byOnset.values()) {
      expect(mids.size).toBeLessThanOrEqual(1);
    }

    const quarterApprox = 0.22;
    const eighthApprox = 0.1;
    for (const n of notes) {
      expect(n.duration).toBeGreaterThanOrEqual(eighthApprox * 0.85);
      expect(n.duration).toBeLessThanOrEqual(quarterApprox * 1.25);
    }
  });

  it('intro: first bar of section can be sparse (no notes) when sectionRootStartBar matches', () => {
    const notes = generateGmCatalogBassNotes(
      { id: 'i1', section: 'intro', barStart: 1, barLength: 1, sectionRootStartBar: 1 },
      testState() as never,
      parseKey('A minor'),
      ['Am7']
    );
    expect(notes.length).toBe(0);
  });

  it('intro: a later 1-bar tile still gets notes when sectionRootStartBar is the section start', () => {
    const notes = generateGmCatalogBassNotes(
      { id: 'i2', section: 'intro', barStart: 2, barLength: 1, sectionRootStartBar: 1 },
      testState() as never,
      parseKey('A minor'),
      ['Am7']
    );
    expect(notes.length).toBeGreaterThan(0);
  });
});

describe('generateGmCatalogPianoKeysNotes', () => {
  it('uses MIDI velocities in 50–90 for all voiced notes', () => {
    const notes = generateGmCatalogPianoKeysNotes(
      sectionVerse4Bars(),
      testState() as never,
      parseKey('C major'),
      ['Cmaj7']
    );
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      const mv = approxMidiVelocity(n.velocity);
      expect(mv).toBeGreaterThanOrEqual(50);
      expect(mv).toBeLessThanOrEqual(90);
    }
  });
});

describe('generateGmCatalogGuitarNotes', () => {
  it('uses at most six simultaneous chord tones and strum or arp timing', () => {
    const notes = generateGmCatalogGuitarNotes(
      sectionVerse4Bars(),
      testState({ noteDensity: 0.2 }) as never,
      parseKey('G minor'),
      ['Gm7', 'Cm7']
    );
    expect(notes.length).toBeGreaterThan(0);

    const barStarts = [0, 1, 2, 3];
    for (const b of barStarts) {
      const inBar = notes.filter((n) => n.time >= b - 0.001 && n.time < b + 0.999);
      const byTime = new Map<number, number[]>();
      for (const n of inBar) {
        const k = Math.round(n.time * 1000) / 1000;
        if (!byTime.has(k)) byTime.set(k, []);
        byTime.get(k)!.push(n.midi);
      }
      const maxSimul = Math.max(0, ...[...byTime.values()].map((g) => new Set(g).size));
      expect(maxSimul).toBeLessThanOrEqual(6);
    }
  });
});

describe('generateGmCatalogStringsNotes', () => {
  it('uses long sustains and velocity swell in MIDI 40–90', () => {
    const notes = generateGmCatalogStringsNotes(
      { ...sectionVerse4Bars(), barLength: 4 },
      testState() as never,
      parseKey('D minor'),
      ['Dm7', 'Bbmaj7', 'C7', 'Fm7']
    );
    expect(notes.length).toBeGreaterThan(0);
    const durs = notes.map((n) => n.duration);
    expect(Math.max(...durs)).toBeGreaterThanOrEqual(0.35);

    for (const n of notes) {
      const mv = approxMidiVelocity(n.velocity);
      expect(mv).toBeGreaterThanOrEqual(40);
      expect(mv).toBeLessThanOrEqual(90);
    }
  });
});

describe('generateGmCatalogBrassNotes', () => {
  it('keeps short punches, velocities 80–110, and limited polyphony', () => {
    const notes = generateGmCatalogBrassNotes(
      sectionVerse4Bars(),
      testState() as never,
      parseKey('F major'),
      ['Fmaj7']
    );
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) {
      expect(n.duration).toBeLessThanOrEqual(0.12);
      const mv = approxMidiVelocity(n.velocity);
      expect(mv).toBeGreaterThanOrEqual(80);
      expect(mv).toBeLessThanOrEqual(110);
    }

    const events = [...notes].sort((a, b) => a.time - b.time);
    for (let i = 0; i < events.length; i += 1) {
      const t0 = events[i]!.time;
      let active = 0;
      for (let j = 0; j < events.length; j += 1) {
        const n = events[j]!;
        if (n.time <= t0 && t0 < n.time + n.duration) {
          active += 1;
        }
      }
      expect(active).toBeLessThanOrEqual(3);
    }
  });
});

describe('generateGmDrumKitNotes', () => {
  it('only emits defined GM drum pitches', () => {
    const sec = sectionVerse4Bars();
    const bases = [
      testState({ style: 'lofi', genre: { ...LOFI_CONFIG, id: 'lofi', drumStyle: 'lofi' } }),
      testState({ style: 'hiphop', genre: { ...LOFI_CONFIG, id: 'hiphop', drumStyle: 'trap' } }),
      testState({ style: 'rock', genre: { ...LOFI_CONFIG, id: 'rock', drumStyle: 'edm' } }),
      testState({ style: 'edm', genre: { ...LOFI_CONFIG, id: 'edm', drumStyle: 'edm' } })
    ];
    for (const st of bases) {
      const notes = generateGmDrumKitNotes(sec, st as never);
      expect(notes.length).toBeGreaterThan(0);
      for (const n of notes) {
        expect(GM_DRUM_PITCHES.has(n.midi)).toBe(true);
      }
    }
  });

  it('hip-hop flavor lengthens downbeat kick (808-style weight)', () => {
    const notes = generateGmDrumKitNotes(
      sectionVerse4Bars(),
      testState({
        style: 'hiphop',
        genre: { ...LOFI_CONFIG, drumStyle: 'trap' }
      }) as never
    );
    const downKicks = notes.filter((n) => n.midi === 36 && Math.abs(n.time % 1) < 0.02);
    expect(downKicks.some((k) => k.duration >= 0.25)).toBe(true);
  });

  it('rock flavor uses four-on-the-floor kick', () => {
    const notes = generateGmDrumKitNotes(
      sectionVerse4Bars(),
      testState({
        style: 'rock',
        genre: { ...LOFI_CONFIG, drumStyle: 'edm' }
      }) as never
    );
    const bar0 = notes.filter((n) => n.time >= 0 && n.time < 1 && n.midi === 36);
    expect(bar0.length).toBeGreaterThanOrEqual(4);
  });
});

describe('generateGmCatalogSynthLeadNotes', () => {
  it('produces scale-tone melody with eighth/sixteenth note durations and occasional bends', () => {
    const notes = generateGmCatalogSynthLeadNotes(
      sectionVerse4Bars(),
      testState() as never,
      parseKey('A minor'),
      ['Am7']
    );
    expect(notes.length).toBeGreaterThan(3);
    const eighthish = notes.filter((n) => n.duration >= 0.12 && n.duration <= 0.2);
    const sixteenthish = notes.filter((n) => n.duration >= 0.06 && n.duration < 0.12);
    expect(eighthish.length + sixteenthish.length).toBeGreaterThan(0);
    expect(notes.some((n) => n.bendSemitones !== undefined)).toBe(true);
  });
});

describe('generateGmCatalogSynthPadNotes', () => {
  it('uses whole-bar chords, soft velocity, and pan spread', () => {
    const notes = generateGmCatalogSynthPadNotes(
      sectionVerse4Bars(),
      testState() as never,
      parseKey('Eb major'),
      ['Ebmaj7', 'Abmaj7']
    );
    expect(notes.length).toBeGreaterThan(1);
    for (const n of notes) {
      const mv = approxMidiVelocity(n.velocity);
      expect(mv).toBeGreaterThanOrEqual(30);
      expect(mv).toBeLessThanOrEqual(60);
      expect(n.duration).toBeGreaterThanOrEqual(0.85);
    }
    const pans = notes.map((n) => n.pan ?? 0);
    expect(Math.max(...pans) - Math.min(...pans)).toBeGreaterThan(0.5);
  });
});

describe('clampGeneratedClipsNoteRange', () => {
  it('clamps generated MIDI to track range', () => {
    const clip: MidiClip = {
      id: 'c1',
      trackId: 't1',
      section: 'verse',
      pattern: 'p',
      startBar: 1,
      lengthBars: 1,
      notes: [
        { id: 'n1', midi: 40, pitch: 'E2', time: 0, duration: 0.5, velocity: 0.5 },
        { id: 'n2', midi: 80, pitch: 'G#5', time: 0, duration: 0.5, velocity: 0.5 }
      ] as MidiNoteEvent[]
    };
    const [out] = clampGeneratedClipsNoteRange([clip], 50, 70);
    expect(out!.notes[0]!.midi).toBe(50);
    expect(out!.notes[1]!.midi).toBe(70);
  });
});
