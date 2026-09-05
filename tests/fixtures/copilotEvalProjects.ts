import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../../src/common/types';

function note(id: string, pitch: number, startTick: number, durationTicks = 480, velocity = 80): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks, velocity, channel: 0 };
}

function namedTrack(
  id: string,
  name: string,
  type: Track['type'],
  clips: Array<{
    sectionId: string;
    section: 'intro' | 'chorus';
    startBar: number;
    length: number;
    notes: MidiNoteEvent[];
  }>,
  extra?: { role?: Track['role'] }
): Track {
  return {
    id,
    name,
    type,
    ...(extra?.role ? { role: extra.role } : {}),
    color: '#888',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: clips.map((clip) => ({
        id: `clip-${id}-${clip.sectionId}`,
        trackId: id,
        sectionId: clip.sectionId,
        section: clip.section,
        startBar: clip.startBar,
        lengthBars: clip.length,
        length: clip.length,
        pattern: `${id}-${clip.section}`,
        notes: clip.notes,
        updatedAt: '2020-01-01T00:00:00.000Z',
      })),
    },
  };
}

const CORE_CLIPS = {
  melody: [
    { sectionId: 'sec-intro', section: 'intro' as const, startBar: 1, length: 8, notes: [note('m-intro', 72, 0, 960)] },
    {
      sectionId: 'sec-chorus',
      section: 'chorus' as const,
      startBar: 9,
      length: 8,
      notes: [note('m-ch1', 76, 0, 960), note('m-ch2', 79, 7680, 960)],
    },
  ],
  piano: [
    { sectionId: 'sec-intro', section: 'intro' as const, startBar: 1, length: 8, notes: [note('p-intro', 60, 0, 1920)] },
    {
      sectionId: 'sec-chorus',
      section: 'chorus' as const,
      startBar: 9,
      length: 8,
      notes: [note('p-ch1', 60, 0, 1920), note('p-ch2', 64, 7680, 1920)],
    },
  ],
  bass: [
    { sectionId: 'sec-intro', section: 'intro' as const, startBar: 1, length: 8, notes: [note('b-intro', 36, 0, 1920)] },
    { sectionId: 'sec-chorus', section: 'chorus' as const, startBar: 9, length: 8, notes: [note('b-ch1', 36, 0, 1920)] },
  ],
  drums: [
    { sectionId: 'sec-intro', section: 'intro' as const, startBar: 1, length: 8, notes: [note('d-intro', 36, 0, 240, 90)] },
    { sectionId: 'sec-chorus', section: 'chorus' as const, startBar: 9, length: 8, notes: [note('d-ch1', 36, 0, 240, 100)] },
  ],
};

function baseProject(id: string, name: string, tracks: Track[]): MusicProject {
  // 16-bar song: intro bars 1–8, chorus bars 9–16.
  // Product range convention is barStart inclusive, barEnd exclusive, so the second half is { startBar: 9, endBar: 17 }.
  return {
    version: PROJECT_VERSION,
    id,
    name,
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 96,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 16,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 8 },
      { id: 'sec-chorus', type: 'chorus', startBar: 9, length: 8 },
    ],
    tracks,
    metadata: {
      style: 'lofi',
      mood: 'chill',
      intensity: 0.4,
      noteDensity: 0.35,
      chordProgression: ['Am', 'F', 'C', 'G'],
    },
  };
}

export const COPILOT_EVAL_CORE_TRACK_IDS = ['tr-melody', 'tr-piano', 'tr-bass', 'tr-drums'] as const;

export const COPILOT_EVAL_REALISTIC_TRACK_IDS = [
  'tr-drums',
  'tr-bass-sub',
  'tr-bass-warm',
  'tr-pads',
  'tr-piano',
  'tr-strings',
  'tr-fx',
] as const;

export function copilotEvalProjectA(): MusicProject {
  return baseProject('proj-eval-a', 'Eval Project A', [
    namedTrack('tr-melody', 'Melody', 'lead', CORE_CLIPS.melody),
    namedTrack('tr-piano', 'Piano', 'piano', CORE_CLIPS.piano),
    namedTrack('tr-bass', 'Bass', 'bass', CORE_CLIPS.bass),
    namedTrack('tr-drums', 'Drums', 'drums', CORE_CLIPS.drums),
  ]);
}

/** Production-like names: semantic labels must not equal visible names. */
export function copilotEvalRealisticProject(): MusicProject {
  return baseProject('proj-eval-realistic', 'Eval Realistic Project', [
    namedTrack('tr-drums', 'Drum Lofi', 'drums', CORE_CLIPS.drums, { role: 'drums' }),
    namedTrack('tr-bass-sub', 'Sub bass', 'bass', CORE_CLIPS.bass, { role: 'bass' }),
    namedTrack('tr-bass-warm', 'WarmTapeBass', 'bass', [
      { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 8, notes: [note('bw-intro', 38, 0, 1920)] },
      { sectionId: 'sec-chorus', section: 'chorus', startBar: 9, length: 8, notes: [note('bw-ch1', 38, 0, 1920)] },
    ], { role: 'bass' }),
    namedTrack('tr-pads', 'Pads', 'pads', [
      { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 8, notes: [note('pad-in', 52, 0, 3840, 50)] },
      { sectionId: 'sec-chorus', section: 'chorus', startBar: 9, length: 8, notes: [note('pad-ch', 52, 0, 3840, 50)] },
    ]),
    namedTrack('tr-piano', 'Rhodes', 'piano', CORE_CLIPS.piano, { role: 'harmony' }),
    namedTrack('tr-strings', 'Strings', 'strings', [
      { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 8, notes: [note('str-in', 57, 0, 3840, 55)] },
      { sectionId: 'sec-chorus', section: 'chorus', startBar: 9, length: 8, notes: [note('str-ch', 57, 0, 3840, 60)] },
    ]),
    namedTrack('tr-fx', 'Fx', 'fx', [
      { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 8, notes: [note('fx-in', 80, 0, 480, 40)] },
      { sectionId: 'sec-chorus', section: 'chorus', startBar: 9, length: 8, notes: [note('fx-ch', 80, 0, 480, 45)] },
    ], { role: 'fx' }),
  ]);
}

export function copilotEvalProjectB(): MusicProject {
  return baseProject('proj-eval-b', 'Eval Project B', [
    namedTrack('tr-melody', 'Melody', 'lead', CORE_CLIPS.melody),
    namedTrack('tr-piano', 'Piano', 'piano', CORE_CLIPS.piano),
    namedTrack('tr-bass', 'Bass', 'bass', CORE_CLIPS.bass),
    namedTrack('tr-drums', 'Drums', 'drums', CORE_CLIPS.drums),
    namedTrack('tr-pads', 'Pads', 'pads', [
      { sectionId: 'sec-chorus', section: 'chorus', startBar: 9, length: 8, notes: [note('pad-ch', 52, 0, 3840, 50)] },
    ]),
    namedTrack('tr-strings', 'Strings', 'strings', [
      { sectionId: 'sec-chorus', section: 'chorus', startBar: 9, length: 8, notes: [note('str-ch', 57, 0, 3840, 60)] },
    ]),
    namedTrack('tr-perc', 'Percussion', 'percussion', [
      { sectionId: 'sec-chorus', section: 'chorus', startBar: 9, length: 8, notes: [note('perc-ch', 39, 960, 120, 70)] },
    ]),
  ]);
}
