import { describe, expect, it } from 'vitest';

import { insertLibraryMidiClip, lockNotesToHarmony, snapNotesToProjectScale, trackTypeForMidiLibraryCategory, transposeNotesForProject } from '../src/common/libraryMidiInsert';
import type { MidiNoteEvent, MusicProject, Track } from '../src/common/types';
import { PROJECT_VERSION } from '../src/common/types';

const sampleNotes: MidiNoteEvent[] = [
  { id: 'a', pitch: 60, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 }
];

function project(): MusicProject {
  const track: Track = {
    id: 't1',
    name: 'Keys',
    type: 'piano',
    clips: [],
    color: '#ffd166',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    midiData: { clips: [], template: 'lofi' }
  };
  return {
    version: PROJECT_VERSION,
    id: 'p1',
    name: 'Test',
    createdAt: '2026-09-03T00:00:00.000Z',
    updatedAt: '2026-09-03T00:00:00.000Z',
    bpm: 90,
    key: 'C Minor',
    timeSignature: '4/4',
    durationBars: 32,
    arrangement: [],
    tracks: [track],
    metadata: { template: 'default', style: 'lofi' }
  };
}

describe('libraryMidiInsert', () => {
  it('transposes melodic notes and skips drums', () => {
    const melodic = transposeNotesForProject(sampleNotes, 'A minor', 'C Minor', false);
    expect(melodic[0]?.pitch).toBe(63);
    const drums = transposeNotesForProject(
      [{ ...sampleNotes[0]!, channel: 9, pitch: 36 }],
      'A minor',
      'C Minor',
      true
    );
    expect(drums[0]?.pitch).toBe(36);
  });

  it('maps library categories to track types', () => {
    expect(trackTypeForMidiLibraryCategory('Drums')).toBe('drums');
    expect(trackTypeForMidiLibraryCategory('Strings')).toBe('strings');
    expect(trackTypeForMidiLibraryCategory('Chords')).toBe('piano');
    expect(trackTypeForMidiLibraryCategory('Melodies')).toBe('lead');
  });

  it('copies notes into a new clip without mutating the library source', () => {
    const next = insertLibraryMidiClip(project(), {
      clip: { id: 'clip-1', name: 'Late Night Rhodes', bars: 4, category: 'Chords', key: 'A minor' },
      notes: sampleNotes,
      trackId: 't1',
      barStart: 1
    });
    const inserted = next.tracks[0]?.midiData?.clips[0];
    expect(inserted?.pattern).toBe('clip-1');
    expect(inserted?.startBar).toBe(1);
    expect(inserted?.notes[0]?.id).not.toBe(sampleNotes[0]?.id);
    inserted!.notes[0]!.pitch = 1;
    expect(sampleNotes[0]?.pitch).toBe(60);
  });

  it('still inserts when drum MIDI lands on a piano track (compatibility is toast-only)', () => {
    const next = insertLibraryMidiClip(project(), {
      clip: { id: 'drum-1', name: 'Kick Pattern', bars: 2, category: 'Drums', key: 'C Major' },
      notes: sampleNotes,
      trackId: 't1',
      barStart: 9
    });
    expect(next.tracks[0]?.midiData?.clips.some((c) => c.pattern === 'drum-1')).toBe(true);
  });
});

describe('library harmonic lock', () => {
  it('snaps out-of-key notes onto the project scale', () => {
    const notes: MidiNoteEvent[] = [
      { id: 'a', pitch: 61, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 }
    ];
    const snapped = snapNotesToProjectScale(notes, 'C Minor');
    expect(snapped[0]?.pitch).not.toBe(61);
    expect([60, 62, 63]).toContain(snapped[0]?.pitch);
  });

  it('moves bass notes onto chord pitch classes in the same bar', () => {
    const bass: MidiNoteEvent[] = [
      { id: 'b', pitch: 41, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 }
    ];
    const chords: MidiNoteEvent[] = [
      { id: 'c', pitch: 60, startTick: 0, durationTicks: 1920, velocity: 80, channel: 0 },
      { id: 'c2', pitch: 64, startTick: 0, durationTicks: 1920, velocity: 80, channel: 0 },
      { id: 'c3', pitch: 67, startTick: 0, durationTicks: 1920, velocity: 80, channel: 0 }
    ];
    const locked = lockNotesToHarmony(bass, chords, 1920);
    expect([0, 4, 7]).toContain((locked[0]?.pitch ?? 0) % 12);
    expect(locked[0]?.pitch).not.toBe(41);
  });
});
