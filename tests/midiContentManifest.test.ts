import { describe, expect, it } from 'vitest';

import { midiFileToNoteEvents, noteEventsToMidiBytes } from '../src/common/midiFileToNoteEvents';
import { parseMidiContentManifest, searchMidiContentClips } from '../src/common/midiContentPack';
import type { MidiNoteEvent } from '../src/common/types';

const sampleNotes: MidiNoteEvent[] = [
  { id: 'a', pitch: 60, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 },
  { id: 'b', pitch: 64, startTick: 480, durationTicks: 240, velocity: 90, channel: 0 }
];

function makeManifest(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    packId: 'midi-core',
    packVersion: 1,
    clipCount: 1,
    sha256: 'abc',
    byteSize: 10,
    createdAt: '2026-09-03T00:00:00.000Z',
    changelog: 'test',
    clips: [
      {
        id: 'clip-1',
        name: 'Late Night Rhodes',
        category: 'Chords',
        tags: ['lofi', 'rhodes'],
        bpm: 85,
        timeSignature: '4/4',
        bars: 4,
        path: 'clips/chords/late-night-rhodes.mid',
        provenance: 'melodex-generated',
        instrumentId: 'rhodes',
        key: 'A minor'
      }
    ],
    ...overrides
  };
}

describe('parseMidiContentManifest', () => {
  it('parses a valid manifest', () => {
    const manifest = parseMidiContentManifest(makeManifest());
    expect(manifest.packVersion).toBe(1);
    expect(manifest.clips).toHaveLength(1);
    expect(manifest.clips[0]?.id).toBe('clip-1');
  });

  it('parses v2 clip metadata fields', () => {
    const manifest = parseMidiContentManifest(
      makeManifest({
        packVersion: 2,
        clips: [
          {
            ...makeManifest().clips[0],
            sourceFamily: 'chord-progression',
            musicalRole: 'harmony-block',
            subCategory: 'block'
          }
        ]
      })
    );
    expect(manifest.packVersion).toBe(2);
    expect(manifest.clips[0]?.sourceFamily).toBe('chord-progression');
    expect(manifest.clips[0]?.musicalRole).toBe('harmony-block');
  });

  it('rejects duplicate ids, unsafe paths, and clipCount mismatch', () => {
    expect(() =>
      parseMidiContentManifest(
        makeManifest({
          clipCount: 2,
          clips: [
            makeManifest().clips[0],
            { ...makeManifest().clips[0], id: 'clip-1', path: 'clips/chords/other.mid' }
          ]
        })
      )
    ).toThrow(/Duplicate/);
    expect(() =>
      parseMidiContentManifest(
        makeManifest({
          clips: [{ ...makeManifest().clips[0], path: '../secret.mid' }]
        })
      )
    ).toThrow(/unsafe path/);
    expect(() => parseMidiContentManifest(makeManifest({ clipCount: 9 }))).toThrow(/clipCount/);
  });
});

describe('searchMidiContentClips', () => {
  it('filters by query and category', () => {
    const clips = parseMidiContentManifest(makeManifest()).clips;
    expect(searchMidiContentClips(clips, 'rhodes').map((clip) => clip.id)).toEqual(['clip-1']);
    expect(searchMidiContentClips(clips, '', 'Drums')).toEqual([]);
    expect(searchMidiContentClips(clips, 'night', 'Chords')).toHaveLength(1);
  });

  it('searches sourceFamily and musicalRole metadata', () => {
    const clips = parseMidiContentManifest(
      makeManifest({
        clips: [
          {
            ...makeManifest().clips[0],
            sourceFamily: 'guitar-figure',
            musicalRole: 'fingerpick'
          }
        ]
      })
    ).clips;
    expect(searchMidiContentClips(clips, 'guitar-figure')).toHaveLength(1);
    expect(searchMidiContentClips(clips, 'fingerpick')).toHaveLength(1);
  });
});

describe('midiFileToNoteEvents', () => {
  it('round-trips notes through SMF bytes', () => {
    const bytes = noteEventsToMidiBytes(sampleNotes, 85, 'test');
    const parsed = midiFileToNoteEvents(bytes);
    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed.every((note) => note.pitch >= 0 && note.pitch <= 127)).toBe(true);
    expect(parsed.every((note) => note.durationTicks > 0)).toBe(true);
    expect(parsed.some((note) => note.pitch === 60)).toBe(true);
  });
});
