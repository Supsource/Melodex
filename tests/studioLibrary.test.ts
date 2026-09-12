import { describe, expect, it } from 'vitest';

import { tileLibraryNotes } from '../src/common/libraryMidiInsert';
import { DAW_TOOLS } from '../src/common/aiCopilotShared';
import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import type { MidiContentClipMeta } from '../src/common/midiContentPack';
import { hydrateProjectFromStudioLibrary } from '../src/musicLibrary/hydrateFromStudioLibrary';
import {
  inferStudioGenre,
  pickLibraryBundle,
  scoreMidiClipForRole,
  selectHydrationClips,
  type StudioLibraryQuery
} from '../src/musicLibrary/retrieveStudioLibrary';
import { applyGenreSynthPack } from '../src/services/mixBrain/genreInstruments';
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

  it('assigns unique clips and mutes extra layers instead of stamping one loop on every track', () => {
    const guitarA: Track = {
      id: 't-g1',
      name: 'Clean Guitar',
      type: 'guitar',
      clips: [],
      color: '#ffd166',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      instrumentId: 'gm-048',
      gmProgram: 48,
      midiData: {
        clips: [
          {
            id: 'cg1',
            trackId: 't-g1',
            section: 'chorus',
            startBar: 9,
            lengthBars: 8,
            pattern: 'generated',
            notes: [{ id: 'old', pitch: 60, startTick: 0, durationTicks: 240, velocity: 80, channel: 0 }],
            updatedAt: '2026-09-12T00:00:00.000Z'
          }
        ],
        template: 'lofi'
      }
    };
    const guitarB: Track = {
      ...guitarA,
      id: 't-g2',
      name: 'Guitar',
      midiData: {
        clips: [
          {
            id: 'cg2',
            trackId: 't-g2',
            section: 'chorus',
            startBar: 9,
            lengthBars: 8,
            pattern: 'generated',
            notes: [{ id: 'old2', pitch: 64, startTick: 0, durationTicks: 240, velocity: 80, channel: 0 }],
            updatedAt: '2026-09-12T00:00:00.000Z'
          }
        ],
        template: 'lofi'
      }
    };
    const strings: Track = {
      ...guitarA,
      id: 't-str',
      name: 'Strings',
      type: 'strings',
      instrumentId: 'stringEnsemble',
      midiData: {
        clips: [
          {
            id: 'cs1',
            trackId: 't-str',
            section: 'chorus',
            startBar: 9,
            lengthBars: 8,
            pattern: 'generated',
            notes: [{ id: 'old3', pitch: 67, startTick: 0, durationTicks: 480, velocity: 70, channel: 0 }],
            updatedAt: '2026-09-12T00:00:00.000Z'
          }
        ],
        template: 'lofi'
      }
    };
    const project: MusicProject = {
      version: PROJECT_VERSION,
      id: 'p2',
      name: 'Beat',
      createdAt: '2026-09-12T00:00:00.000Z',
      updatedAt: '2026-09-12T00:00:00.000Z',
      bpm: 86,
      key: 'A minor',
      timeSignature: '4/4',
      durationBars: 16,
      arrangement: [
        { id: 'intro', type: 'intro', startBar: 1, length: 8 },
        { id: 'chorus', type: 'chorus', startBar: 9, length: 8 }
      ],
      tracks: [guitarA, guitarB, strings],
      metadata: { style: 'lofi', mood: 'chill' }
    };

    const next = hydrateProjectFromStudioLibrary(
      project,
      {
        clips: [
          {
            clip: clipMeta({
              id: 'g-riff',
              name: 'Muted Riff',
              category: 'Guitar',
              genre: 'lofi',
              key: 'A minor',
              bpm: 86,
              bars: 4
            }),
            notes: [{ id: 'g', pitch: 52, startTick: 0, durationTicks: 240, velocity: 90, channel: 0 }]
          },
          {
            clip: clipMeta({
              id: 's-pad',
              name: 'Soft Strings Chorus',
              category: 'Strings',
              genre: 'lofi',
              key: 'A minor',
              bpm: 86,
              bars: 4
            }),
            notes: [{ id: 's', pitch: 67, startTick: 0, durationTicks: 960, velocity: 70, channel: 0 }]
          }
        ]
      },
      { prompt: 'generate a chill lofi beat, yet rock', seed: 'hydrate-unique' }
    );

    const g1 = getTrackClips(next.tracks[0]!)[0];
    expect(g1?.pattern).toBe('g-riff');
    expect(next.tracks[1]?.muted).toBe(true);
    expect(next.tracks[2]?.muted).toBe(true);
    expect(getTrackClips(next.tracks[1]!)[0]?.pattern).not.toBe('g-riff');
  });

  it('fills empty intro/verse for core roles from the library loop', () => {
    const bass: Track = {
      id: 't-bass',
      name: 'Lo-Fi Sub Bass',
      type: 'bass',
      clips: [],
      color: '#4cc9f0',
      volume: -6,
      pan: 0,
      muted: false,
      solo: false,
      midiData: {
        clips: [
          {
            id: 'cb',
            trackId: 't-bass',
            section: 'chorus',
            startBar: 9,
            lengthBars: 8,
            pattern: 'generated',
            notes: [{ id: 'old', pitch: 40, startTick: 0, durationTicks: 480, velocity: 100, channel: 0 }],
            updatedAt: '2026-09-12T00:00:00.000Z'
          }
        ],
        template: 'lofi'
      }
    };
    const project: MusicProject = {
      version: PROJECT_VERSION,
      id: 'p3',
      name: 'Beat',
      createdAt: '2026-09-12T00:00:00.000Z',
      updatedAt: '2026-09-12T00:00:00.000Z',
      bpm: 86,
      key: 'A minor',
      timeSignature: '4/4',
      durationBars: 16,
      arrangement: [
        { id: 'intro', type: 'intro', startBar: 1, length: 8 },
        { id: 'chorus', type: 'chorus', startBar: 9, length: 8 }
      ],
      tracks: [bass],
      metadata: { style: 'lofi', mood: 'chill' }
    };

    const next = hydrateProjectFromStudioLibrary(
      project,
      {
        clips: [
          {
            clip: clipMeta({
              id: 'bass-groove',
              name: 'Jack Left-Hand Groove',
              category: 'Bass',
              genre: 'lofi',
              key: 'A minor',
              bpm: 86,
              bars: 4
            }),
            notes: [{ id: 'b', pitch: 33, startTick: 0, durationTicks: 480, velocity: 110, channel: 0 }]
          }
        ]
      },
      { prompt: 'generate a chill lofi beat', seed: 'hydrate-fill' }
    );

    const clips = getTrackClips(next.tracks[0]!);
    expect(clips.some((clip) => clip.startBar === 1 && clip.section === 'intro')).toBe(true);
    expect(clips.some((clip) => clip.pattern === 'bass-groove')).toBe(true);
  });
});

describe('studio library genre + retrieval', () => {
  it('prefers lofi over rock when both appear in the prompt', () => {
    expect(inferStudioGenre('generate a chill lofi beat, yet rock', 'hiphop')).toBe('lofi');
  });

  it('loads more than one clip per role for hydration', () => {
    const clips = [
      clipMeta({ id: 'g1', name: 'Riff A', category: 'Guitar', genre: 'rock', bpm: 100, tags: ['rock'] }),
      clipMeta({ id: 'g2', name: 'Riff B', category: 'Guitar', genre: 'rock', bpm: 102, tags: ['rock'] }),
      clipMeta({ id: 's1', name: 'Pads', category: 'Strings', genre: 'rock', bpm: 100, tags: ['rock'] })
    ];
    const selected = selectHydrationClips(clips, {
      prompt: 'rock song',
      genre: 'rock',
      mood: 'energetic',
      key: 'E minor',
      bpm: 100,
      seed: 'rock-1',
      roles: ['support']
    });
    expect(selected.map((clip) => clip.id)).toEqual(expect.arrayContaining(['g1', 'g2', 's1']));
  });
});

describe('sampled playback remaps', () => {
  it('does not leave a guitar track on a string-ensemble GM program', () => {
    const project = {
      version: PROJECT_VERSION,
      id: 'p4',
      name: 't',
      bpm: 86,
      key: 'A minor',
      timeSignature: '4/4',
      arrangement: [],
      tracks: [
        {
          id: 'g',
          name: 'Clean Guitar',
          type: 'guitar',
          clips: [],
          color: '#000',
          volume: 0,
          pan: 0,
          muted: false,
          solo: false,
          instrumentId: 'gm-048',
          gmProgram: 48
        }
      ],
      durationBars: 16,
      createdAt: '',
      updatedAt: '',
      metadata: {}
    } as unknown as MusicProject;
    const packed = applyGenreSynthPack(project, 'lofi');
    expect(packed.tracks[0]?.instrumentId).not.toBe('gm-048');
    expect(packed.tracks[0]?.gmProgram).not.toBe(48);
    expect(packed.tracks[0]?.rendererId).toBe('sampled:guitar_acoustic');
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
