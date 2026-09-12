import { describe, expect, it } from 'vitest';

import { tileLibraryNotes } from '../src/common/libraryMidiInsert';
import { DAW_TOOLS } from '../src/common/aiCopilotShared';
import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import type { MidiContentClipMeta } from '../src/common/midiContentPack';
import { hydrateProjectFromStudioLibrary } from '../src/musicLibrary/hydrateFromStudioLibrary';
import {
  pickLibraryBundle,
  scoreMidiClipForRole,
  type StudioLibraryQuery
} from '../src/musicLibrary/retrieveStudioLibrary';
import { getTrackClips } from '../src/common/tracks';

function clipMeta(partial: Partial<MidiContentClipMeta> & Pick<MidiContentClipMeta, 'id' | 'name' | 'category'>): MidiContentClipMeta {
  return {
    tags: [],
    bpm: 90,
    timeSignature: '4/4',
    bars: 4,
    path: `${partial.id}.mid`,
    provenance: 'melodex-authored',
    ...partial
  };
}

const query: StudioLibraryQuery = {
  prompt: 'generate a cool trap beat',
  genre: 'hiphop',
  mood: 'energetic',
  key: 'E minor',
  bpm: 95,
  seed: 'cool-trap',
  roles: ['drums', 'bass', 'chords']
};

describe('studio library retrieval', () => {
  it('prefers same-genre, near-BPM clips for each role', () => {
    const drumsFar = clipMeta({
      id: 'drum-house',
      name: 'Four on the Floor',
      category: 'Drums',
      genre: 'edm',
      bpm: 128,
      tags: ['house']
    });
    const drumsHit = clipMeta({
      id: 'drum-trap',
      name: 'Trap Bounce',
      category: 'Drums',
      genre: 'hiphop',
      bpm: 95,
      tags: ['trap']
    });
    const bassHit = clipMeta({
      id: 'bass-808',
      name: '808 Slide',
      category: 'Bass',
      genre: 'hiphop',
      key: 'E minor',
      bpm: 94,
      tags: ['trap', '808']
    });
    const chordsHit = clipMeta({
      id: 'chords-ep',
      name: 'Dark Keys',
      category: 'Chords',
      genre: 'hiphop',
      key: 'E minor',
      bpm: 90,
      tags: ['trap']
    });

    expect(scoreMidiClipForRole(drumsHit, 'drums', query)).toBeGreaterThan(
      scoreMidiClipForRole(drumsFar, 'drums', query)
    );

    const bundle = pickLibraryBundle([drumsFar, drumsHit, bassHit, chordsHit], query);
    expect(bundle.clips.drums?.id).toBe('drum-trap');
    expect(bundle.clips.bass?.id).toBe('bass-808');
    expect(bundle.clips.chords?.id).toBe('chords-ep');
  });

  it('does not assign a drum clip to a harmonic role', () => {
    const drums = clipMeta({ id: 'only-drums', name: 'Kit', category: 'Drums', genre: 'hiphop', bpm: 95 });
    const bundle = pickLibraryBundle([drums], query);
    expect(bundle.clips.drums?.id).toBe('only-drums');
    expect(bundle.clips.bass).toBeUndefined();
    expect(bundle.clips.chords).toBeUndefined();
  });
});

describe('hydrateProjectFromStudioLibrary', () => {
  it('replaces generated notes with tiled library MIDI and records clip ids', () => {
    const notes: MidiNoteEvent[] = [
      { id: 'src', pitch: 36, startTick: 0, durationTicks: 240, velocity: 110, channel: 9 }
    ];
    const generated: MidiNoteEvent[] = [
      { id: 'old', pitch: 42, startTick: 0, durationTicks: 120, velocity: 80, channel: 9 }
    ];
    const drums: Track = {
      id: 't-drums',
      name: 'Trap Kit',
      type: 'drums',
      clips: [],
      color: '#ff7a59',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      midiData: {
        clips: [
          {
            id: 'c1',
            trackId: 't-drums',
            section: 'verse',
            startBar: 1,
            lengthBars: 8,
            pattern: 'generated',
            notes: generated,
            updatedAt: '2026-09-12T00:00:00.000Z'
          }
        ],
        template: 'hiphop'
      }
    };
    const project: MusicProject = {
      version: PROJECT_VERSION,
      id: 'p1',
      name: 'Beat',
      createdAt: '2026-09-12T00:00:00.000Z',
      updatedAt: '2026-09-12T00:00:00.000Z',
      bpm: 95,
      key: 'E minor',
      timeSignature: '4/4',
      durationBars: 16,
      arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
      tracks: [drums],
      metadata: { style: 'hiphop', mood: 'energetic' }
    };

    const next = hydrateProjectFromStudioLibrary(
      project,
      {
        clips: [
          {
            clip: clipMeta({
              id: 'drum-trap',
              name: 'Trap Bounce',
              category: 'Drums',
              genre: 'hiphop',
              bpm: 95,
              bars: 4
            }),
            notes
          }
        ]
      },
      { prompt: 'generate a cool trap beat', seed: 'hydrate-1' }
    );

    const clip = getTrackClips(next.tracks[0]!)[0];
    expect(clip?.pattern).toBe('drum-trap');
    expect(clip?.name).toBe('Trap Bounce');
    expect(clip?.notes.some((note) => note.pitch === 36)).toBe(true);
    expect(clip?.notes.some((note) => note.id === 'old')).toBe(false);
    expect(clip?.notes.length).toBeGreaterThan(1);
    expect(next.metadata.studioLibraryUsed).toEqual([
      expect.objectContaining({ clipId: 'drum-trap', role: 'drums' })
    ]);
  });
});

describe('tileLibraryNotes', () => {
  it('repeats a 4-bar loop across 8 bars', () => {
    const notes: MidiNoteEvent[] = [
      { id: 'a', pitch: 60, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 }
    ];
    const tiled = tileLibraryNotes(notes, 4, 8);
    expect(tiled).toHaveLength(2);
    expect(tiled[1]?.startTick).toBe(4 * 4 * 480);
  });
});

describe('copilot library tools', () => {
  it('registers search and insert tools', () => {
    const names = DAW_TOOLS.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'searchLibraryMidi',
        'insertLibraryMidi',
        'searchLibraryInstruments',
        'setTrackInstrument'
      ])
    );
  });
});
