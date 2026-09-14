import { describe, expect, it } from 'vitest';

import { defaultInstrumentForTrackType } from '../src/common/audio';
import { getClipStartBar } from '../src/common/project';
import { getTrackClips } from '../src/common/tracks';
import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { BASS_PITCH_MAX, bassLineAllowedPitchesForBar, generateBassLine } from '../src/core-music/generator/BassLine';
import { compileProposal } from '../src/music-ops/compile';
import { chordTonesAtBar, sectionHarmonyPlanForRange } from '../src/music-ops/harmonyAtBar';
import { trackNoteSignature } from '../src/music-ops/notes';
import { mergeProposalConstraints, previewMusicalEdit } from '../src/music-ops/pipeline';
import { generateScopedPattern } from '../src/music-ops/scopedGenerate';
import type { MusicalEditProposal } from '../src/music-ops/types';
import { routeUserCommand } from '../src/services/aiCommandRouter';

const ORIGINAL_PROMPT =
  'Add a melodic bassline to the chorus that follows the chord progression. Keep everything else unchanged.';

function note(id: string, pitch: number, startTick: number, durationTicks = 1920, velocity = 80): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks, velocity, channel: 0 };
}

function namedTrack(
  id: string,
  name: string,
  type: Track['type'],
  clips: Array<{
    sectionId: string;
    section: 'intro' | 'verse' | 'chorus';
    startBar: number;
    length: number;
    notes: MidiNoteEvent[];
  }>
): Track {
  return {
    id,
    name,
    type,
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
        updatedAt: '2020-01-01T00:00:00.000Z'
      }))
    }
  };
}

function chorusPianoNotes(): MidiNoteEvent[] {
  return [
    note('c1', 60, 0),
    note('c2', 64, 0),
    note('c3', 67, 0),
    note('f1', 65, 1920),
    note('f2', 69, 1920),
    note('f3', 72, 1920),
    note('g1', 67, 3840),
    note('g2', 71, 3840),
    note('g3', 74, 3840),
    note('a1', 69, 5760),
    note('a2', 72, 5760),
    note('a3', 76, 5760)
  ];
}

function basslineFixture(includeBass = false): MusicProject {
  const tracks: Track[] = [
    namedTrack('tr-piano', 'Piano', 'piano', [
      {
        sectionId: 'sec-verse',
        section: 'verse',
        startBar: 5,
        length: 8,
        notes: [note('pv1', 60, 0), note('pv2', 64, 0), note('pv3', 67, 0)]
      },
      {
        sectionId: 'sec-chorus',
        section: 'chorus',
        startBar: 13,
        length: 4,
        notes: chorusPianoNotes()
      }
    ]),
    namedTrack('tr-drums', 'Drums', 'drums', [
      {
        sectionId: 'sec-verse',
        section: 'verse',
        startBar: 5,
        length: 8,
        notes: [note('dv1', 36, 0, 240, 100)]
      },
      {
        sectionId: 'sec-chorus',
        section: 'chorus',
        startBar: 13,
        length: 4,
        notes: [note('dc1', 36, 0, 240, 100), note('dc2', 38, 480, 240, 90)]
      }
    ])
  ];
  if (includeBass) {
    tracks.push(
      namedTrack('tr-bass', 'Bass', 'bass', [
        {
          sectionId: 'sec-verse',
          section: 'verse',
          startBar: 5,
          length: 8,
          notes: [note('bv1', 36, 0)]
        },
        {
          sectionId: 'sec-chorus',
          section: 'chorus',
          startBar: 13,
          length: 4,
          notes: [note('bc1', 40, 0)]
        }
      ])
    );
  }
  return {
    version: PROJECT_VERSION,
    id: 'proj-bassline-edit',
    name: 'Bassline fixture',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 96,
    key: 'C Major',
    timeSignature: '4/4',
    durationBars: 16,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'sec-verse', type: 'verse', startBar: 5, length: 8 },
      { id: 'sec-chorus', type: 'chorus', startBar: 13, length: 4 }
    ],
    tracks,
    metadata: {
      style: 'lofi',
      musicPlan: {
        harmony: { progression: ['C', 'F', 'G', 'Am'] }
      }
    }
  };
}

function createBassProposal(section: 'chorus' | 'verse' = 'chorus'): MusicalEditProposal {
  const barRange = section === 'chorus'
    ? { startBar: 13, endBar: 17 }
    : { startBar: 5, endBar: 13 };
  return {
    explanation: `Add a bassline in the ${section} that follows the existing harmony.`,
    intent: 'create bass in named section',
    scope: { sectionTypes: [section], barRange },
    constraints: [
      { type: 'KEEP_HARMONY' },
      { type: 'KEEP_RHYTHM' },
      { type: 'ONLY_CHANGE_SECTION', sectionType: section }
    ],
    changes: [{
      kind: 'generatePattern',
      targetMode: 'create',
      trackType: 'bass',
      patternType: 'rhythmic',
      harmonySource: 'project',
      barRange
    }]
  };
}

function reuseBassProposal(trackId: string, section: 'chorus' | 'verse' = 'chorus'): MusicalEditProposal {
  const barRange = section === 'chorus'
    ? { startBar: 13, endBar: 17 }
    : { startBar: 5, endBar: 13 };
  return {
    explanation: `Rewrite the existing bass in the ${section}.`,
    intent: 'reuse bass in named section',
    scope: { sectionTypes: [section], barRange },
    constraints: [
      { type: 'KEEP_HARMONY' },
      { type: 'KEEP_RHYTHM' },
      { type: 'ONLY_CHANGE_SECTION', sectionType: section }
    ],
    changes: [{
      kind: 'generatePattern',
      targetMode: 'reuse',
      trackId,
      trackType: 'bass',
      patternType: 'rhythmic',
      harmonySource: 'project',
      barRange
    }]
  };
}

function bassTrack(project: MusicProject): Track | undefined {
  return project.tracks.find((track) => track.type === 'bass' || track.id.startsWith('tr-pat-bass'));
}

function pitchesInSection(track: Track, startBar: number, endBar: number): number[] {
  const pitches: number[] = [];
  for (const clip of getTrackClips(track)) {
    const clipStart = getClipStartBar(clip);
    for (const entry of clip.notes) {
      const abs = clipStart + entry.startTick / (480 * 4);
      if (abs >= startBar && abs < endBar) {
        pitches.push(entry.pitch);
      }
    }
  }
  return pitches;
}

describe('bassline edit pipeline', () => {
  const prompts = [
    ORIGINAL_PROMPT,
    'Add a walking bassline to the verse',
    'Add a simple bassline to the chorus',
    'Add a bassline that follows the piano chords',
    'Replace the chorus bass',
    'Make the bass more melodic and keep the chords'
  ];

  it('routes filled-project bass adds to the planner instead of GM matching', () => {
    const project = basslineFixture();
    for (const prompt of prompts) {
      expect(routeUserCommand(prompt, project).kind, prompt).toBe('delegate_llm');
    }
  });

  it('compiles a create-bass generatePattern for the original prompt', () => {
    const project = basslineFixture();
    const merged = mergeProposalConstraints(ORIGINAL_PROMPT, project, createBassProposal());
    const compiled = compileProposal(merged, project);
    expect(compiled).toHaveLength(1);
    const mutation = compiled[0];
    expect(mutation?.type).toBe('generatePattern');
    if (mutation?.type !== 'generatePattern') {
      return;
    }
    expect(mutation.createTrack?.trackType).toBe('bass');
    expect(mutation.createTrack?.name).toBe('Bass');
    expect(mutation.createTrack?.instrumentId).toBe(defaultInstrumentForTrackType('bass'));
    expect(mutation.createTrack?.role).toBe('bass');
    expect(mutation.barRange).toEqual({ startBar: 13, endBar: 17 });
    expect(mutation.trackId).toBe('tr-pat-bass-13-17');
    expect(mutation.createTrack?.instrumentId).not.toBe('drum_acoustic');
  });

  it('applies a chorus bassline from BassLine and leaves unrelated tracks/sections unchanged', () => {
    const project = basslineFixture();
    const pianoBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!);
    const drumsBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-drums')!);
    const versePianoBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!, {
      startBar: 5,
      endBar: 13
    });
    const preview = previewMusicalEdit(
      project,
      mergeProposalConstraints(ORIGINAL_PROMPT, project, createBassProposal()),
      ORIGINAL_PROMPT
    );
    expect(preview.compileError).toBeUndefined();
    expect(preview.status).toBe('preview');
    expect(preview.verification.every((row) => row.status !== 'FAILED')).toBe(true);

    const added = preview.proposedProject.tracks.find((track) => track.id === 'tr-pat-bass-13-17');
    expect(added).toBeTruthy();
    expect(added?.type).toBe('bass');
    expect(added?.name).not.toMatch(/melodic tom/i);
    expect(added?.gmProgram).not.toBe(117);
    expect(added?.instrumentId).toBe('bass_round');

    const chorusPitches = pitchesInSection(added!, 13, 17);
    expect(chorusPitches.length).toBeGreaterThan(0);
    expect(chorusPitches.every((pitch) => pitch <= BASS_PITCH_MAX)).toBe(true);
    expect(pitchesInSection(added!, 5, 13)).toHaveLength(0);

    const plan = sectionHarmonyPlanForRange(project, { startBar: 13, endBar: 17 });
    const expected = generateBassLine(4, 0.55, plan, { genre: 'lofi' }, 'proj-bassline-edit:bass:tr-pat-bass-13-17:13-17');
    expect(chorusPitches).toEqual(expected.map((phrase) => phrase.pitch));

    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!)).toBe(pianoBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-drums')!)).toBe(drumsBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!, {
      startBar: 5,
      endBar: 13
    })).toBe(versePianoBefore);
  });

  it('reuses an existing bass track when replacing the chorus bass', () => {
    const project = basslineFixture(true);
    const verseBassBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-bass')!, {
      startBar: 5,
      endBar: 13
    });
    const pianoBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!);
    const preview = previewMusicalEdit(
      project,
      mergeProposalConstraints('Replace the chorus bass', project, reuseBassProposal('tr-bass')),
      'Replace the chorus bass'
    );
    expect(preview.status).toBe('preview');
    expect(preview.mutations.some((mutation) => mutation.type === 'generatePattern' && mutation.trackId === 'tr-bass' && !mutation.createTrack)).toBe(true);
    const bass = preview.proposedProject.tracks.find((track) => track.id === 'tr-bass');
    expect(bass).toBeTruthy();
    expect(pitchesInSection(bass!, 13, 17).length).toBeGreaterThan(0);
    expect(pitchesInSection(bass!, 13, 17)).not.toEqual([40]);
    expect(trackNoteSignature(bass!, { startBar: 5, endBar: 13 })).toBe(verseBassBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!)).toBe(pianoBefore);
    expect(preview.proposedProject.tracks.some((track) => /melodic tom/i.test(track.name))).toBe(false);
  });

  it('scopes a verse bass create to the verse', () => {
    const project = basslineFixture();
    const preview = previewMusicalEdit(
      project,
      mergeProposalConstraints('Add a walking bassline to the verse', project, createBassProposal('verse')),
      'Add a walking bassline to the verse'
    );
    expect(preview.status).toBe('preview');
    const added = bassTrack(preview.proposedProject);
    expect(added?.type).toBe('bass');
    expect(pitchesInSection(added!, 5, 13).length).toBeGreaterThan(0);
    expect(pitchesInSection(added!, 13, 17)).toHaveLength(0);
  });

  it('generateScopedPattern on a bass host stays in bass register instead of mid-register arps', () => {
    const project = basslineFixture();
    const mutation = {
      type: 'generatePattern' as const,
      trackId: 'tr-pat-bass-13-17',
      createTrack: {
        name: 'Bass',
        trackType: 'bass' as const,
        instrumentId: defaultInstrumentForTrackType('bass'),
        role: 'bass' as const
      },
      barRange: { startBar: 13, endBar: 17 },
      patternType: 'rhythmic' as const,
      subdivision: '8th' as const,
      octave: 3,
      role: 'accompaniment' as const
    };
    const notes = generateScopedPattern(project, mutation, 13, { type: 'bass' });
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((entry) => entry.pitch <= BASS_PITCH_MAX)).toBe(true);
    const midArpTones = chordTonesAtBar(project, 13, mutation.barRange, 4);
    expect(notes.some((entry) => midArpTones.includes(entry.pitch))).toBe(false);
  });

  it('keeps BassLine approach and neighbor notes instead of requiring chord tones only', () => {
    const project = basslineFixture();
    const preview = previewMusicalEdit(
      project,
      mergeProposalConstraints(ORIGINAL_PROMPT, project, createBassProposal()),
      ORIGINAL_PROMPT
    );
    const added = preview.proposedProject.tracks.find((track) => track.id === 'tr-pat-bass-13-17');
    expect(added).toBeTruthy();
    const chorusPitches = pitchesInSection(added!, 13, 17);
    const plan = sectionHarmonyPlanForRange(project, { startBar: 13, endBar: 17 });
    const allowed = new Set(
      [0, 1, 2, 3].flatMap((bar) => bassLineAllowedPitchesForBar(plan, bar))
    );
    expect(chorusPitches.every((pitch) => allowed.has(pitch))).toBe(true);
    expect(preview.status).toBe('preview');
    expect(preview.verification.every((row) => row.status !== 'FAILED')).toBe(true);
  });
});
