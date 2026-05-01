import { describe, expect, it } from 'vitest';

import type { MidiNoteEvent, Track } from '../src/common/types';
import {
  extractRhythm,
  getLastNotes,
  getMotif,
  getNotesInSection,
  replaceNotesInSectionRange,
  applyTrackMemorySectionVariation,
  sectionTimeRange
} from '../src/musicEngine/trackMemoryVariation';

function n(id: string, midi: number, time: number, dur = 0.2, vel = 0.8): MidiNoteEvent {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return {
    id,
    midi,
    pitch: `${names[midi % 12]}${Math.floor(midi / 12) - 1}`,
    time,
    duration: dur,
    velocity: vel
  };
}

function mkTrack(notesIntro: MidiNoteEvent[], notesVerse: MidiNoteEvent[]): Track {
  return {
    id: 'tbass',
    name: 'Bass',
    type: 'bass',
    color: '#000',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        {
          id: 'ci',
          trackId: 'tbass',
          section: 'intro',
          startBar: 1,
          lengthBars: 4,
          pattern: 'p',
          notes: notesIntro,
          updatedAt: ''
        },
        {
          id: 'cv',
          trackId: 'tbass',
          section: 'verse',
          startBar: 5,
          lengthBars: 4,
          pattern: 'p',
          notes: notesVerse,
          updatedAt: ''
        }
      ]
    }
  };
}

describe('trackMemoryVariation helpers', () => {
  it('sectionTimeRange matches global note window', () => {
    const { t0, t1 } = sectionTimeRange({ barStart: 5, barLength: 4 });
    expect(t0).toBe(4);
    expect(t1).toBe(8);
  });

  it('getLastNotes picks last by time', () => {
    const notes = [n('a', 48, 0), n('b', 50, 1), n('c', 52, 2)];
    expect(getLastNotes(notes, 2).map((x) => x.midi)).toEqual([50, 52]);
  });

  it('extractRhythm returns onset grid multiples', () => {
    const t0 = 0;
    const beats = extractRhythm([n('a', 48, t0), n('b', 50, t0 + 0.25), n('c', 52, t0 + 0.5)], t0, 4);
    expect(beats.every((x) => Math.abs(Math.round(x * 16) - x * 16) < 1e-9)).toBe(true);
  });

  it('getMotif favors strong notes', () => {
    const low = { ...n('a', 48, 0), velocity: 0.2 };
    const hi = { ...n('b', 60, 0.1), velocity: 0.95, duration: 0.5 };
    const m = getMotif([low, hi], 2);
    expect(m.some((x) => x.midi === 60)).toBe(true);
  });
});

describe('applyTrackMemorySectionVariation', () => {
  it('evolves verse from intro snapshot deterministically', () => {
    const intro = [n('1', 40, 0), n('2', 43, 1), n('3', 45, 2)];
    const verse = [
      { ...n('d', 50, 4), velocity: 0.3 },
      { ...n('e', 55, 5), velocity: 0.3 }
    ];
    const track = mkTrack(intro, verse);
    const arr = [
      { id: 'i', section: 'intro' as const, barStart: 1, barLength: 4 },
      { id: 'v', section: 'verse' as const, barStart: 5, barLength: 4 }
    ];
    const out = applyTrackMemorySectionVariation([track], arr, 'tok-mem-fixed', {
      intensity: 0.6,
      beatsPerBar: 4,
      projectKey: 'A Minor'
    });

    expect(out).toHaveLength(1);
    const introNotesAfter = getNotesInSection(out[0]!, arr[0]!);
    const verseNotesAfter = getNotesInSection(out[0]!, arr[1]!);
    expect(introNotesAfter.length).toBeGreaterThan(0);
    expect(introNotesAfter.length).toBeLessThanOrEqual(intro.length);
    expect(verseNotesAfter.length).toBeGreaterThan(0);

    const out2 = applyTrackMemorySectionVariation([track], arr, 'tok-mem-fixed', {
      intensity: 0.6,
      beatsPerBar: 4,
      projectKey: 'A Minor'
    });
    expect(JSON.stringify(out[0]?.midiData?.clips.flatMap((c) => c.notes))).toBe(
      JSON.stringify(out2[0]?.midiData?.clips.flatMap((c) => c.notes))
    );
  });

  it('replaceNotesInSectionRange keeps notes outside span', () => {
    const t = mkTrack(
      [n('a', 40, 0), n('b', 41, 0.25)],
      [n('kill', 60, 4), n('kill2', 62, 4.25)]
    );
    const sec = { id: 'v', section: 'verse' as const, barStart: 5, barLength: 4 };
    const shifted = sectionTimeRange(sec);
    const rebuilt = replaceNotesInSectionRange(t, sec, [n('x', 43, shifted.t0 + 0.1), n('y', 45, shifted.t0 + 1)]);
    const all = rebuilt.midiData!.clips.flatMap((c) => c.notes);
    expect(all.filter((x) => x.time < 4 && x.time >= 0).length).toBeGreaterThan(0);
    expect(all.some((x) => x.midi >= 43 && x.midi <= 45)).toBe(true);
  });

  it('replaceNotesInSectionRange with empty notes is a no-op (does not strip the span)', () => {
    const t = mkTrack([n('a', 40, 0), n('b', 41, 0.25)], [n('v', 50, 4)]);
    const sec = { id: 'i', section: 'intro' as const, barStart: 1, barLength: 4 };
    const before = t.midiData!.clips.flatMap((c) => c.notes).length;
    const out = replaceNotesInSectionRange(t, sec, []);
    expect(out.midiData!.clips.flatMap((c) => c.notes).length).toBe(before);
  });

  it('replaceNotesInSectionRange allowEmptyClear strips notes in the section span', () => {
    const t = mkTrack([n('a', 40, 0), n('b', 41, 0.25)], [n('v', 50, 4)]);
    const sec = { id: 'i', section: 'intro' as const, barStart: 1, barLength: 4 };
    const out = replaceNotesInSectionRange(t, sec, [], { allowEmptyClear: true });
    const introLeft = getNotesInSection(out, sec);
    expect(introLeft.length).toBe(0);
    expect(out.midiData!.clips.flatMap((c) => c.notes).length).toBeGreaterThan(0);
  });

  it('replaceNotesInSectionRange distributes notes across tiled clips (piano-roll visibility)', () => {
    const sec = { id: 'v', section: 'verse' as const, barStart: 7, barLength: 8 };
    const track: Track = {
      id: 'hat',
      name: 'Hi-Hat',
      type: 'hihat',
      color: '#000',
      volume: 0,
      pan: 0,
      muted: false,
      solo: false,
      clips: [],
      midiData: {
        clips: [
          {
            id: 'c1',
            trackId: 'hat',
            section: 'verse',
            startBar: 7,
            lengthBars: 2,
            pattern: 'p',
            notes: [n('o', 42, 6.25)],
            updatedAt: ''
          },
          {
            id: 'c2',
            trackId: 'hat',
            section: 'verse',
            startBar: 9,
            lengthBars: 6,
            pattern: 'p',
            notes: [n('p', 42, 8.5)],
            updatedAt: ''
          }
        ]
      }
    };
    const rebuilt = replaceNotesInSectionRange(track, sec, [
      n('a', 42, 6.1),
      n('b', 42, 10.25)
    ]);
    const clips = rebuilt.midiData!.clips;
    expect(clips[0]!.notes.some((x) => Math.abs(x.time - 6.1) < 1e-6)).toBe(true);
    expect(clips[1]!.notes.some((x) => Math.abs(x.time - 10.25) < 1e-6)).toBe(true);
  });
});
