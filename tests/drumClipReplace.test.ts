import { describe, expect, it } from 'vitest';

import { applyTrackInstrumentSelection } from '../src/common/audio';
import { insertLibraryMidiClip } from '../src/common/libraryMidiInsert';
import type { ResolvedMusicalAttachment } from '../src/common/musicalContext';
import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { createMidiNotesFromPattern, getPatternById } from '../src/music/midiPatterns';
import { compileProposal, CompileProposalError } from '../src/music-ops/compile';
import { ensureAttachedClipReplace, ensureDrumKitSwap } from '../src/music-ops/ensureTrackReplace';
import { previewMusicalEdit } from '../src/music-ops/pipeline';
import type { MusicalEditProposal } from '../src/music-ops/types';

function note(id: string, pitch: number, startTick: number, channel = 9): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks: 120, velocity: 100, channel };
}

function drumsTrack(): Track {
  return {
    id: 't-drums',
    name: 'Dusty Drums',
    type: 'drums',
    role: 'drums',
    color: '#f97316',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    instrumentId: 'dustyDrums',
    rendererId: 'sampled:kit_lofi',
    clips: [],
    midiData: {
      clips: [
        {
          id: 'clip-drums-verse',
          trackId: 't-drums',
          section: 'verse',
          startBar: 10,
          lengthBars: 8,
          length: 8,
          pattern: 'dusty',
          notes: [note('old-kick', 36, 0)],
          updatedAt: '2020-01-01T00:00:00.000Z'
        }
      ]
    }
  };
}

function bassTrack(): Track {
  return {
    id: 't-bass',
    name: 'Lo-Fi Sub Bass',
    type: 'bass',
    role: 'bass',
    color: '#38bdf8',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        {
          id: 'clip-bass',
          trackId: 't-bass',
          section: 'intro',
          startBar: 1,
          lengthBars: 8,
          length: 8,
          pattern: 'bass',
          notes: [note('bass-1', 40, 0, 0)],
          updatedAt: '2020-01-01T00:00:00.000Z'
        }
      ]
    }
  };
}

function project(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-drum-replace',
    name: 'Drum Replace',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 75,
    key: 'D Minor',
    timeSignature: '4/4',
    durationBars: 32,
    arrangement: [
      { id: 's-intro', type: 'intro', startBar: 1, length: 9 },
      { id: 's-verse', type: 'verse', startBar: 10, length: 8 }
    ],
    tracks: [drumsTrack(), bassTrack()],
    metadata: { style: 'lofi', mood: 'chill' }
  };
}

const basicBeat: ResolvedMusicalAttachment = {
  kind: 'midi_clip',
  source: 'library',
  id: 'drum-basic-beat',
  name: 'Basic Beat',
  bars: 1,
  notes: [
    note('bb-k', 36, 0),
    note('bb-s', 38, 960)
  ]
};

const removeAndCreate: MusicalEditProposal = {
  explanation: 'Swap dusty drums for a new kit',
  intent: 'replace drums',
  scope: {},
  constraints: [],
  changes: [
    { kind: 'removeTrack', trackId: 't-drums' },
    {
      kind: 'generatePattern',
      targetMode: 'create',
      trackType: 'drums',
      patternType: 'rhythmic',
      barRange: { startBar: 10, endBar: 52 }
    }
  ]
};

describe('drum kit and library clip replace', () => {
  it('switches dusty drums to acoustic GM drums without deleting the track', () => {
    const preview = previewMusicalEdit(
      project(),
      { ...removeAndCreate, changes: [] },
      'change the dusty drums with normal drums'
    );
    expect(preview.status).toBe('preview');
    const drums = preview.proposedProject.tracks.find((track) => track.id === 't-drums');
    expect(drums).toBeTruthy();
    expect(preview.proposedProject.tracks.some((track) => track.id === 't-drums')).toBe(true);
    expect(drums?.instrumentId).toBe('drum_acoustic');
    expect(drums?.rendererId).toBeUndefined();
    expect(getTrackClips(drums!).flatMap((clip) => clip.notes).map((row) => row.pitch)).toEqual([36]);
  });

  it('tiles an attached Basic Beat onto the existing dusty drums clips', () => {
    const preview = previewMusicalEdit(
      project(),
      removeAndCreate,
      'use this drums instead of dusty drums',
      [basicBeat]
    );
    expect(preview.status).toBe('preview');
    expect(preview.proposedProject.tracks.some((track) => track.id === 't-drums')).toBe(true);
    expect(preview.proposedProject.tracks.filter((track) => track.type === 'drums')).toHaveLength(1);

    const drums = preview.proposedProject.tracks.find((track) => track.id === 't-drums')!;
    const verse = getTrackClips(drums).find((clip) => clip.startBar === 10);
    const pitches = new Set((verse?.notes ?? []).map((row) => row.pitch));
    expect(pitches.has(36)).toBe(true);
    expect(pitches.has(38)).toBe(true);
    expect((verse?.notes ?? []).length).toBeGreaterThan(2);
    expect(drums.instrumentId).toBe('drum_acoustic');
    expect(drums.rendererId).toBeUndefined();

    const bass = preview.proposedProject.tracks.find((track) => track.id === 't-bass');
    expect(getTrackClips(bass!).flatMap((clip) => clip.notes).map((row) => row.pitch)).toEqual([40]);
  });

  it('replaces overlapping timeline clips when dropping a library drum pattern', () => {
    const next = insertLibraryMidiClip(project(), {
      clip: { id: 'drum-basic-beat', name: 'Basic Beat', bars: 1, category: 'Drums', key: 'C Major' },
      notes: basicBeat.notes,
      trackId: 't-drums',
      barStart: 10
    });
    const verse = next.tracks[0]?.midiData?.clips.find((clip) => clip.startBar === 10);
    expect(verse?.pattern).toBe('drum-basic-beat');
    expect(verse?.notes.some((row) => row.pitch === 38)).toBe(true);
    expect(next.tracks[0]?.id).toBe('t-drums');
  });
});

function guitarTrack(): Track {
  return {
    id: 't-gtr',
    name: 'Jazz Guitar',
    type: 'guitar',
    role: 'harmony',
    color: '#ca8a04',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    instrumentId: 'guitar_jazz',
    clips: [],
    midiData: {
      clips: [
        {
          id: 'clip-gtr-verse',
          trackId: 't-gtr',
          section: 'verse',
          startBar: 10,
          lengthBars: 8,
          length: 8,
          pattern: 'jazz',
          notes: [note('gtr-old', 64, 0, 0)],
          updatedAt: '2020-01-01T00:00:00.000Z'
        }
      ]
    }
  };
}

function rhodesTrack(): Track {
  return {
    id: 't-rhodes',
    name: 'Rhodes',
    type: 'electric_piano',
    role: 'harmony',
    color: '#eab308',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    clips: [],
    midiData: {
      clips: [
        {
          id: 'clip-rhodes',
          trackId: 't-rhodes',
          section: 'verse',
          startBar: 10,
          lengthBars: 8,
          length: 8,
          pattern: 'rhodes',
          notes: [note('rhodes-old', 60, 0, 0)],
          updatedAt: '2020-01-01T00:00:00.000Z'
        }
      ]
    }
  };
}

function guitarProject(): MusicProject {
  return {
    ...project(),
    id: 'p-gtr-replace',
    tracks: [drumsTrack(), bassTrack(), guitarTrack(), rhodesTrack()]
  };
}

const acousticGallop: ResolvedMusicalAttachment = {
  kind: 'midi_clip',
  source: 'library',
  id: 'ambient-acoustic-gallop',
  name: 'Ambient Acoustic Gallop',
  bars: 2,
  notes: [
    note('g-e', 40, 0, 0),
    note('g-b', 47, 240, 0),
    note('g-e2', 52, 480, 0)
  ]
};

describe('guitar library clip replace', () => {
  it('tiles an attached guitar clip onto Jazz Guitar even if planner notes are omitted', () => {
    const preview = previewMusicalEdit(
      guitarProject(),
      {
        explanation: 'Swap jazz guitar',
        intent: 'replace guitar',
        scope: {},
        constraints: [],
        changes: [
          {
            kind: 'replaceNotes',
            trackId: 't-gtr'
          },
          {
            kind: 'generatePattern',
            targetMode: 'create',
            trackType: 'guitar',
            patternType: 'arpeggiated',
            barRange: { startBar: 10, endBar: 18 }
          }
        ]
      },
      'use this instead of jazz guitar',
      [acousticGallop]
    );
    expect(preview.status).toBe('preview');
    expect(preview.proposedProject.tracks.filter((track) => /guitar/i.test(track.type))).toHaveLength(1);
    const guitar = preview.proposedProject.tracks.find((track) => track.id === 't-gtr')!;
    const verse = getTrackClips(guitar).find((clip) => clip.startBar === 10);
    const pitches = new Set((verse?.notes ?? []).map((row) => row.pitch));
    expect(pitches.has(40)).toBe(true);
    expect(pitches.has(47)).toBe(true);
    expect((verse?.notes ?? []).some((row) => row.pitch === 64)).toBe(false);
    const bass = preview.proposedProject.tracks.find((track) => track.id === 't-bass');
    expect(getTrackClips(bass!).flatMap((clip) => clip.notes).map((row) => row.pitch)).toEqual([40]);
    const rhodes = preview.proposedProject.tracks.find((track) => track.id === 't-rhodes');
    expect(getTrackClips(rhodes!).flatMap((clip) => clip.notes).map((row) => row.pitch)).toEqual([60]);
  });

  it('tiles from the attachment when the planner returns no usable changes', () => {
    const preview = previewMusicalEdit(
      guitarProject(),
      {
        explanation: 'Apply the attached musical clip to the named track.',
        intent: 'replace clip',
        scope: {},
        constraints: [],
        changes: []
      },
      'use this instead of jazz guitar',
      [acousticGallop]
    );
    expect(preview.status).toBe('preview');
    const guitar = preview.proposedProject.tracks.find((track) => track.id === 't-gtr')!;
    const verse = getTrackClips(guitar).find((clip) => clip.startBar === 10);
    expect((verse?.notes ?? []).map((row) => row.pitch)).toEqual(expect.arrayContaining([40, 47, 52]));
    expect((verse?.notes ?? []).some((row) => row.pitch === 64)).toBe(false);
  });
});

function trapKitTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 't-trap',
    name: 'Trap Kit',
    type: 'drums',
    role: 'drums',
    color: '#f97316',
    volume: -6,
    pan: 0,
    muted: false,
    solo: false,
    instrumentId: 'trapKit',
    clips: [],
    midiData: { clips: [] },
    ...overrides
  };
}

function darkTrapPadTrack(): Track {
  return {
    id: 't-pad',
    name: 'Dark Trap Pad',
    type: 'synth',
    role: 'harmony',
    color: '#a855f7',
    volume: -8,
    pan: 0,
    muted: false,
    solo: false,
    instrumentId: 'darkTrapPad',
    clips: [],
    midiData: {
      clips: [
        {
          id: 'clip-pad',
          trackId: 't-pad',
          section: 'intro',
          startBar: 1,
          lengthBars: 9,
          length: 9,
          pattern: 'pad',
          notes: [note('pad-old', 60, 0, 0)],
          updatedAt: '2020-01-01T00:00:00.000Z'
        }
      ]
    }
  };
}

function trapKitProject(trap: Track = trapKitTrack()): MusicProject {
  return {
    ...project(),
    id: 'p-trap-replace',
    tracks: [trap, darkTrapPadTrack(), bassTrack()]
  };
}

function breakbeatAttachment(): ResolvedMusicalAttachment {
  const pattern = getPatternById('drum-breakbeat');
  if (!pattern) {
    throw new Error('Missing drum-breakbeat pattern');
  }
  return {
    kind: 'midi_clip',
    source: 'library',
    id: pattern.id,
    name: pattern.name,
    bars: pattern.durationBars,
    notes: createMidiNotesFromPattern(pattern, 1, 9)
  };
}

const incompleteTrapReplace: MusicalEditProposal = {
  explanation: 'Use the attached clip instead of Trap Kit',
  intent: 'replace trap kit',
  scope: {},
  constraints: [],
  changes: [
    {
      kind: 'replaceNotes',
      trackId: 't-trap'
    }
  ]
};

describe('attached Breakbeat replaceNotes hydration', () => {
  it('applies Breakbeat notes when planner omit notes and the user says use this instead of trap kit', () => {
    const attachment = breakbeatAttachment();
    const expectedPitches = [...new Set(attachment.notes.map((row) => row.pitch))];
    expect(expectedPitches.length).toBeGreaterThan(0);

    const preview = previewMusicalEdit(
      trapKitProject(),
      incompleteTrapReplace,
      'use this instead of trap kit',
      [attachment]
    );

    expect(preview.status).toBe('preview');
    expect(preview.compileError).toBeUndefined();
    expect(preview.proposedProject.tracks.some((track) => track.id === 't-trap')).toBe(true);

    const trap = preview.proposedProject.tracks.find((track) => track.id === 't-trap')!;
    const pitches = new Set(getTrackClips(trap).flatMap((clip) => clip.notes).map((row) => row.pitch));
    for (const pitch of expectedPitches) {
      expect(pitches.has(pitch)).toBe(true);
    }

    const pad = preview.proposedProject.tracks.find((track) => track.id === 't-pad');
    expect(getTrackClips(pad!).flatMap((clip) => clip.notes).map((row) => row.pitch)).toEqual([60]);
    const bass = preview.proposedProject.tracks.find((track) => track.id === 't-bass');
    expect(getTrackClips(bass!).flatMap((clip) => clip.notes).map((row) => row.pitch)).toEqual([40]);
  });

  it('still fails compile when replaceNotes has no notes and no attachment', () => {
    const song = trapKitProject();
    expect(() => compileProposal(incompleteTrapReplace, song)).toThrow(CompileProposalError);
    expect(() => compileProposal(incompleteTrapReplace, song)).toThrow(/replaceNotes requires notes/);

    const preview = previewMusicalEdit(song, incompleteTrapReplace, 'use this instead of trap kit');
    expect(preview.status).toBe('invalid');
    expect(preview.compileError).toBe('replaceNotes requires notes.');
  });

  it('does not overwrite a valid replaceNotes that already contains notes', () => {
    const authored: MidiNoteEvent[] = [
      note('authored-1', 101, 0),
      note('authored-2', 103, 480)
    ];
    const proposal: MusicalEditProposal = {
      ...incompleteTrapReplace,
      changes: [
        {
          kind: 'replaceNotes',
          trackId: 't-trap',
          barRange: { startBar: 1, endBar: 10 },
          notes: authored
        }
      ]
    };
    const song = trapKitProject();
    const attachment = breakbeatAttachment();
    const hydrated = ensureAttachedClipReplace(
      proposal,
      song,
      'use this instead of trap kit',
      [attachment]
    );
    expect(hydrated.changes).toHaveLength(1);
    expect(hydrated.changes[0]?.kind).toBe('replaceNotes');
    expect(hydrated.changes[0]?.notes?.map((row) => row.pitch)).toEqual([101, 103]);

    const preview = previewMusicalEdit(song, proposal, 'use this instead of trap kit', [attachment]);
    expect(preview.status).toBe('preview');
    const trap = preview.proposedProject.tracks.find((track) => track.id === 't-trap')!;
    const pitches = getTrackClips(trap).flatMap((clip) => clip.notes).map((row) => row.pitch);
    expect(pitches).toEqual(expect.arrayContaining([101, 103]));
    expect(pitches.some((pitch) => pitch === 38)).toBe(false);
  });

  it('does not let drum kit swap destroy a hydrated attached-clip replacement', () => {
    const attachment = breakbeatAttachment();
    const expectedPitches = [...new Set(attachment.notes.map((row) => row.pitch))];
    const song = trapKitProject(trapKitTrack({
      instrumentId: 'dustyDrums',
      rendererId: 'sampled:kit_lofi'
    }));
    const prompt = 'use this instead of trap kit';
    const hydrated = ensureAttachedClipReplace(incompleteTrapReplace, song, prompt, [attachment]);
    expect(hydrated.changes.some((change) => (
      change.kind === 'replaceNotes' && (change.notes?.length ?? 0) > 0
    ))).toBe(true);

    const afterKitSwap = ensureDrumKitSwap(hydrated, song, prompt);
    expect(afterKitSwap.changes.some((change) => (
      change.kind === 'replaceNotes' && (change.notes?.length ?? 0) > 0
    ))).toBe(true);
    expect(afterKitSwap.changes.some((change) => change.kind === 'setInstrumentation')).toBe(false);

    const preview = previewMusicalEdit(song, incompleteTrapReplace, prompt, [attachment]);
    expect(preview.status).toBe('preview');
    const trap = preview.proposedProject.tracks.find((track) => track.id === 't-trap')!;
    const pitches = new Set(getTrackClips(trap).flatMap((clip) => clip.notes).map((row) => row.pitch));
    for (const pitch of expectedPitches) {
      expect(pitches.has(pitch)).toBe(true);
    }
  });

  it('does not hydrate from an attachment with empty notes', () => {
    const preview = previewMusicalEdit(
      trapKitProject(),
      incompleteTrapReplace,
      'use this instead of trap kit',
      [{
        kind: 'midi_clip',
        source: 'library',
        id: 'drum-breakbeat',
        name: 'Breakbeat',
        bars: 2,
        notes: []
      }]
    );
    expect(preview.status).toBe('invalid');
    expect(preview.compileError).toBe('replaceNotes requires notes.');
  });
});

describe('applyTrackInstrumentSelection drum renderer', () => {
  it('clears sampled:kit_lofi when switching to acoustic drums', () => {
    const next = applyTrackInstrumentSelection(drumsTrack(), 'drum_acoustic');
    expect(next.instrumentId).toBe('drum_acoustic');
    expect(next.rendererId).toBeUndefined();
  });

  it('keeps sampled:kit_lofi for dusty drums', () => {
    const next = applyTrackInstrumentSelection(
      { ...drumsTrack(), rendererId: undefined },
      'dustyDrums'
    );
    expect(next.rendererId).toBe('sampled:kit_lofi');
  });
});
