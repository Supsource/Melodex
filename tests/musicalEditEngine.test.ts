import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';

import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { DEFAULT_DRUM_LANE_MIDIS } from '../src/common/midiViewLayout';
import { extractConstraintsFromPrompt } from '../src/music-ops/constraints';
import { mergeProposalConstraints, previewMusicalEdit } from '../src/music-ops/pipeline';
import { applyMutations } from '../src/music-ops/apply';
import { compileProposal } from '../src/music-ops/compile';
import { verifyConstraints } from '../src/music-ops/verify';
import { noteAbsStartBar, trackNoteSignature } from '../src/music-ops/notes';
import { getClipStartBar } from '../src/common/project';
import { noteTimelineStartBars } from '../src/common/clips';
import type { MusicalEditProposal } from '../src/music-ops/types';
import type { PlannerProvider, PlannerRequest, PlannerResult } from '../src/ai/planner/types';
import { parseMusicalEditProposal } from '../src/music-ops/schema';
import { projectHistory, snapshotCommand } from '../src/services/projectHistory';
import { composeInterpreterUserPrompt } from '../src/services/chatSession';

function note(id: string, pitch: number, startTick: number, durationTicks = 480, velocity = 80): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks, velocity, channel: 0 };
}

function namedTrack(
  id: string,
  name: string,
  type: Track['type'],
  clips: Array<{ sectionId: string; section: 'intro' | 'verse' | 'chorus'; startBar: number; length: number; notes: MidiNoteEvent[] }>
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
        updatedAt: '2020-01-01T00:00:00.000Z',
      })),
    },
  };
}

function fixtureProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-edit-engine',
    name: 'Edit Engine Fixture',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 96,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 16,
    arrangement: [
      { id: 'sec-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'sec-verse', type: 'verse', startBar: 5, length: 8 },
      { id: 'sec-chorus', type: 'chorus', startBar: 13, length: 4 },
    ],
    tracks: [
      namedTrack('tr-melody', 'Melody', 'lead', [
        { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 4, notes: [note('m1', 72, 0, 960)] },
        { sectionId: 'sec-chorus', section: 'chorus', startBar: 13, length: 4, notes: [note('m2', 76, 0, 960), note('m3', 79, 3840, 960)] },
      ]),
      namedTrack('tr-piano', 'Piano', 'piano', [
        { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 4, notes: [note('p1', 60, 0, 480), note('p2', 64, 1920, 480)] },
        { sectionId: 'sec-chorus', section: 'chorus', startBar: 13, length: 4, notes: [note('p3', 60, 0, 1920), note('p4', 64, 3840, 1920)] },
      ]),
      namedTrack('tr-bass', 'Bass', 'bass', [
        { sectionId: 'sec-chorus', section: 'chorus', startBar: 13, length: 4, notes: [note('b1', 36, 0, 1920)] },
      ]),
      namedTrack('tr-drums', 'Drums', 'drums', [
        { sectionId: 'sec-chorus', section: 'chorus', startBar: 13, length: 4, notes: [
          note('d1', 36, 0, 240, 100),
          note('d2', 38, 480, 240, 90),
          note('d3', 42, 960, 120, 70),
          note('d4', 38, 1440, 240, 90),
        ] },
      ]),
    ],
    metadata: {},
  };
}

const GOLDEN_PROMPT = 'Keep my melody and bass. Make the chorus darker. Add a counter melody only in bars 13–16.';

function goldenProposal(): MusicalEditProposal {
  return {
    explanation: 'Darken chorus harmony and add a counter line in bars 13–16 without touching melody or bass.',
    intent: 'darker chorus with counter melody',
    scope: {
      sectionTypes: ['chorus'],
      barRange: { startBar: 13, endBar: 17 }
    },
    constraints: [
      { type: 'KEEP_MELODY' },
      { type: 'KEEP_BASS' },
      { type: 'ONLY_CHANGE_BARS', barRange: { startBar: 13, endBar: 17 } }
    ],
    changes: [
      { kind: 'changeHarmony', harmony: 'darker' },
      { kind: 'addCounterMelody' }
    ]
  };
}

describe('musical edit engine', () => {
  it('keeps melody and bass, darkens chorus harmony, limits counter melody to bars 13–16', () => {
    const project = fixtureProject();
    const prompt = GOLDEN_PROMPT;
    const merged = mergeProposalConstraints(prompt, project, goldenProposal());
    const preview = previewMusicalEdit(project, merged);
    expect(preview.compileError).toBeUndefined();
    expect(preview.status).toBe('preview');
    expect(preview.verification.every((row) => row.status !== 'FAILED')).toBe(true);

    const melodyBefore = trackNoteSignature(project.tracks.find((t) => t.id === 'tr-melody')!);
    const bassBefore = trackNoteSignature(project.tracks.find((t) => t.id === 'tr-bass')!);
    const melodyAfter = trackNoteSignature(preview.proposedProject.tracks.find((t) => t.id === 'tr-melody')!);
    const bassAfter = trackNoteSignature(preview.proposedProject.tracks.find((t) => t.id === 'tr-bass')!);
    expect(melodyAfter).toBe(melodyBefore);
    expect(bassAfter).toBe(bassBefore);

    const pianoBefore = trackNoteSignature(project.tracks.find((t) => t.id === 'tr-piano')!, { startBar: 13, endBar: 17 });
    const pianoAfter = trackNoteSignature(preview.proposedProject.tracks.find((t) => t.id === 'tr-piano')!, { startBar: 13, endBar: 17 });
    expect(pianoAfter).not.toBe(pianoBefore);

    const introPianoBefore = trackNoteSignature(project.tracks.find((t) => t.id === 'tr-piano')!, { startBar: 1, endBar: 5 });
    const introPianoAfter = trackNoteSignature(preview.proposedProject.tracks.find((t) => t.id === 'tr-piano')!, { startBar: 1, endBar: 5 });
    expect(introPianoAfter).toBe(introPianoBefore);

    const counter = preview.proposedProject.tracks.find((t) => /counter/i.test(t.name));
    expect(counter).toBeTruthy();
    const counterNotes = getTrackClips(counter!).flatMap((clip) => clip.notes.map((n) => ({
      ...n,
      startBar: clip.startBar
    })));
    expect(counterNotes.length).toBeGreaterThan(0);
    for (const row of counterNotes) {
      const abs = noteAbsStartBar(row.startTick, row.startBar);
      expect(abs).toBeGreaterThanOrEqual(13);
      expect(abs).toBeLessThan(17);
    }
  });

  it('stamps keep-melody/bass from the audit prompt without a global bar lock', () => {
    const types = extractConstraintsFromPrompt(
      'Keep the melody and bass exactly unchanged. Make the chorus darker. Add a counter melody only in bars 13–16.',
      fixtureProject()
    ).map((row) => row.type);
    expect(types).toContain('KEEP_MELODY');
    expect(types).toContain('KEEP_BASS');
    expect(types).toContain('KEEP_TEMPO');
    expect(types).toContain('KEEP_KEY');
    expect(types).toContain('KEEP_STRUCTURE');
    expect(types).not.toContain('ONLY_CHANGE_BARS');
  });

  it('does not globally lock bars 13–16 when the chorus also changes', () => {
    const project = fixtureProject();
    const merged = mergeProposalConstraints(
      'Keep the melody and bass exactly unchanged. Make the chorus darker. Add a counter melody only in bars 13–16.',
      project,
      goldenProposal()
    );
    expect(merged.constraints.some((row) => row.type === 'ONLY_CHANGE_BARS')).toBe(false);
    expect(merged.changes.some((change) => change.kind === 'addCounterMelody' && change.barRange?.startBar === 13)).toBe(true);
    const preview = previewMusicalEdit(project, merged);
    expect(preview.status).toBe('preview');
  });

  it('fails KEEP_TEMPO / KEEP_KEY / KEEP_STRUCTURE / ONLY_CHANGE_TRACK when violated', () => {
    const project = fixtureProject();
    const tempo = previewMusicalEdit(project, {
      explanation: 'Speed up',
      intent: 'tempo',
      scope: {},
      constraints: [{ type: 'KEEP_TEMPO' }],
      changes: [{ kind: 'setTempo', tempo: 140 }]
    });
    expect(tempo.verification.some((row) => row.constraint.type === 'KEEP_TEMPO' && row.status === 'FAILED')).toBe(true);

    const key = previewMusicalEdit(project, {
      explanation: 'Retune',
      intent: 'key',
      scope: {},
      constraints: [{ type: 'KEEP_KEY' }],
      changes: [{ kind: 'setKey', key: 'C Major' }]
    });
    expect(key.verification.some((row) => row.constraint.type === 'KEEP_KEY' && row.status === 'FAILED')).toBe(true);

    const drumsOnly = previewMusicalEdit(project, {
      explanation: 'Thin drums only',
      intent: 'drums',
      scope: { roles: ['drums'] },
      constraints: [{ type: 'ONLY_CHANGE_TRACK', trackId: 'tr-drums' }, { type: 'KEEP_STRUCTURE' }],
      changes: [{ kind: 'changeDensity', density: 'sparser', trackId: 'tr-drums' }]
    });
    expect(drumsOnly.status).toBe('preview');
    expect(drumsOnly.verification.some((row) => row.constraint.type === 'KEEP_STRUCTURE' && row.status === 'PASSED')).toBe(true);
    expect(drumsOnly.verification.some((row) => row.constraint.type === 'ONLY_CHANGE_TRACK' && row.status === 'PASSED')).toBe(true);
  });

  it('survives a second accepted drums-density edit', () => {
    const project = fixtureProject();
    const first = previewMusicalEdit(project, mergeProposalConstraints(GOLDEN_PROMPT, project, goldenProposal()));
    expect(first.status).toBe('preview');
    const afterFirst = first.proposedProject;
    const melodyAfterFirst = trackNoteSignature(afterFirst.tracks.find((t) => t.id === 'tr-melody')!);

    const drumsEdit: MusicalEditProposal = {
      explanation: 'Thin the drums.',
      intent: 'less busy drums',
      scope: { roles: ['drums'] },
      constraints: [{ type: 'KEEP_MELODY' }, { type: 'KEEP_BASS' }],
      changes: [{ kind: 'changeDensity', density: 'sparser' }]
    };
    const second = previewMusicalEdit(afterFirst, mergeProposalConstraints('Now make the drums less busy.', afterFirst, drumsEdit));
    expect(second.status).toBe('preview');
    expect(trackNoteSignature(second.proposedProject.tracks.find((t) => t.id === 'tr-melody')!)).toBe(melodyAfterFirst);
    const drumsBefore = getTrackClips(afterFirst.tracks.find((t) => t.id === 'tr-drums')!).flatMap((c) => c.notes).length;
    const drumsAfter = getTrackClips(second.proposedProject.tracks.find((t) => t.id === 'tr-drums')!).flatMap((c) => c.notes).length;
    expect(drumsAfter).toBeLessThan(drumsBefore);
  });

  it('accept then undo restores the pre-edit project; reject does not record history', () => {
    projectHistory.clear();
    const project = fixtureProject();
    const first = previewMusicalEdit(project, mergeProposalConstraints(GOLDEN_PROMPT, project, goldenProposal()));
    expect(first.status).toBe('preview');

    const afterAccept = projectHistory.execute(
      snapshotCommand('golden edit', project, first.proposedProject),
      project
    );
    expect(afterAccept.tracks.some((track) => /counter/i.test(track.name))).toBe(true);
    expect(projectHistory.canUndo()).toBe(true);

    const undone = projectHistory.undo(afterAccept);
    expect(undone).not.toBeNull();
    expect(trackNoteSignature(undone!.tracks.find((t) => t.id === 'tr-melody')!)).toBe(
      trackNoteSignature(project.tracks.find((t) => t.id === 'tr-melody')!)
    );
    expect(undone!.tracks.some((track) => /counter/i.test(track.name))).toBe(false);
  });

  it('rejects a proposal that would rewrite the melody', () => {
    const project = fixtureProject();
    const bad: MusicalEditProposal = {
      explanation: 'Rewrite the lead.',
      intent: 'new melody',
      scope: {},
      constraints: [{ type: 'KEEP_MELODY' }, { type: 'KEEP_BASS' }],
      changes: [{ kind: 'transpose', semitones: 5, trackId: 'tr-melody' }]
    };
    const preview = previewMusicalEdit(project, bad);
    expect(preview.status).toBe('invalid');
    expect(preview.verification.some((row) => row.constraint.type === 'KEEP_MELODY' && row.status === 'FAILED')).toBe(true);
  });
});

describe('proposal isolation', () => {
  const promptA = GOLDEN_PROMPT;
  const promptB = 'Keep the melody exactly as it is. Make the drums twice as dense in bars 17–24.';
  const promptC = 'Only change bars 13–16. Add a piano arpeggio.';

  function projectWithLateDrums(): MusicProject {
    const project = fixtureProject();
    const drums = project.tracks.find((track) => track.id === 'tr-drums')!;
    const clips = getTrackClips(drums);
    return {
      ...project,
      durationBars: 24,
      arrangement: [
        ...project.arrangement,
        { id: 'sec-late', type: 'verse', startBar: 17, length: 8 }
      ],
      tracks: project.tracks.map((track) => {
        if (track.id !== 'tr-drums') {
          return track;
        }
        return {
          ...track,
          midiData: {
            clips: [
              ...clips,
              {
                id: 'clip-tr-drums-late',
                trackId: 'tr-drums',
                sectionId: 'sec-late',
                section: 'verse' as const,
                startBar: 17,
                lengthBars: 8,
                length: 8,
                pattern: 'drums-late',
                notes: [
                  note('d5', 36, 0, 240, 100),
                  note('d6', 38, 480, 240, 90)
                ],
                updatedAt: '2020-01-01T00:00:00.000Z'
              }
            ]
          }
        };
      })
    };
  }

  function leakingPlannerForC(): MusicalEditProposal {
    return {
      explanation: 'Add a piano arpeggio to bars 13–16 while preserving the core melody, tempo, key, and song structure.',
      intent: 'piano arpeggio',
      scope: { barRange: { startBar: 17, endBar: 25 } },
      constraints: [
        { type: 'KEEP_MELODY' },
        { type: 'KEEP_BASS' },
        { type: 'ONLY_CHANGE_BARS', barRange: { startBar: 17, endBar: 25 } }
      ],
      changes: [
        { kind: 'addCounterMelody' },
        { kind: 'changeDensity', density: 'busier', trackId: 'tr-piano', barRange: { startBar: 13, endBar: 17 } }
      ]
    };
  }

  it('ignores historical bar ranges in a composed follow-up blob', () => {
    const composed = composeInterpreterUserPrompt(promptC, {
      recentTurns: [
        { role: 'user', content: promptB },
        { role: 'assistant', content: 'Accepted:\n• Drum Lofi: +111 notes' }
      ],
      lastAffectedTracks: ['Drum Lofi'],
      lastAssistantProposal: 'Accepted: denser drums',
      lastAppliedDelta: ['Drum Lofi: +111 notes'],
      lastScopeLabel: 'bars 17–24'
    });
    const extracted = extractConstraintsFromPrompt(composed, fixtureProject());
    expect(extracted.some((row) => row.type === 'ONLY_CHANGE_BARS' && row.barRange?.startBar === 13 && row.barRange.endBar === 17)).toBe(true);
    expect(extracted.some((row) => row.barRange?.startBar === 17)).toBe(false);
    expect(extracted.some((row) => row.type === 'KEEP_MELODY')).toBe(false);
    expect(extracted.some((row) => row.type === 'KEEP_BASS')).toBe(false);
  });

  it('A then B then C does not inherit prior mutations or bar constraints', () => {
    const initial = projectWithLateDrums();
    const editA = previewMusicalEdit(initial, mergeProposalConstraints(promptA, initial, goldenProposal()));
    expect(editA.status).toBe('preview');
    const afterA = editA.proposedProject;
    expect(afterA.tracks.some((track) => /counter/i.test(track.name))).toBe(true);

    const drumsEdit: MusicalEditProposal = {
      explanation: 'Double drum density in bars 17–24.',
      intent: 'denser drums',
      scope: { roles: ['drums'] },
      constraints: [],
      changes: [{ kind: 'changeDensity', density: 'busier', trackId: 'tr-drums', barRange: { startBar: 17, endBar: 25 } }]
    };
    const editB = previewMusicalEdit(afterA, mergeProposalConstraints(promptB, afterA, drumsEdit));
    expect(editB.status).toBe('preview');
    const afterB = editB.proposedProject;
    const drumsAfterB = getTrackClips(afterB.tracks.find((track) => track.id === 'tr-drums')!).flatMap((clip) => clip.notes).length;
    const drumsAfterA = getTrackClips(afterA.tracks.find((track) => track.id === 'tr-drums')!).flatMap((clip) => clip.notes).length;
    expect(drumsAfterB).toBeGreaterThan(drumsAfterA);
    const counterId = afterB.tracks.find((track) => /counter/i.test(track.name))!.id;
    const counterSig = trackNoteSignature(afterB.tracks.find((track) => track.id === counterId)!);

    const editC = previewMusicalEdit(afterB, mergeProposalConstraints(promptC, afterB, leakingPlannerForC()));
    expect(editC.proposal.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
    expect(editC.mutations.some((mutation) => mutation.type === 'addCounterMelody')).toBe(false);
    expect(editC.mutations.some((mutation) => mutation.type === 'changeDensity' && mutation.trackId === 'tr-drums')).toBe(false);
    const onlyBars = editC.proposal.constraints.filter((row) => row.type === 'ONLY_CHANGE_BARS');
    expect(onlyBars).toHaveLength(1);
    expect(onlyBars[0]?.barRange).toEqual({ startBar: 13, endBar: 17 });
    expect(editC.verification.some((row) => row.constraint.barRange?.startBar === 17)).toBe(false);
    expect(editC.proposedProject.tracks.filter((track) => /counter/i.test(track.name))).toHaveLength(1);
    expect(trackNoteSignature(editC.proposedProject.tracks.find((track) => track.id === counterId)!)).toBe(counterSig);
    expect(getTrackClips(editC.proposedProject.tracks.find((track) => track.id === 'tr-drums')!).flatMap((clip) => clip.notes).length).toBe(drumsAfterB);
    expect(editC.diff.entries.some((entry) => /counter/i.test(entry.summary))).toBe(false);

    const pianoBefore = trackNoteSignature(afterB.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 13, endBar: 17 });
    const pianoAfter = trackNoteSignature(editC.proposedProject.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 13, endBar: 17 });
    expect(pianoAfter).not.toBe(pianoBefore);
    const introPianoBefore = trackNoteSignature(afterB.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 1, endBar: 5 });
    const introPianoAfter = trackNoteSignature(editC.proposedProject.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 1, endBar: 5 });
    expect(introPianoAfter).toBe(introPianoBefore);

    expect(editC.proposedProject.id).toBe(afterB.id);
    expect(editC.status).toBe('preview');
  });

  it('rejected proposal mutations do not leak into the next edit', () => {
    const project = fixtureProject();
    const rejected = previewMusicalEdit(project, mergeProposalConstraints(promptC, project, leakingPlannerForC()));
    expect(rejected.proposal.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
    const next = previewMusicalEdit(project, mergeProposalConstraints(promptC, project, leakingPlannerForC()));
    expect(next.proposedProject.tracks.filter((track) => /counter/i.test(track.name))).toHaveLength(0);
    expect(project.tracks.some((track) => /counter/i.test(track.name))).toBe(false);
  });

  it('the same prompt twice yields independent proposals on the same baseline', () => {
    const project = fixtureProject();
    const first = previewMusicalEdit(project, mergeProposalConstraints(GOLDEN_PROMPT, project, goldenProposal()));
    const second = previewMusicalEdit(project, mergeProposalConstraints(GOLDEN_PROMPT, project, goldenProposal()));
    expect(first.proposedProject.tracks.filter((track) => /counter/i.test(track.name))).toHaveLength(1);
    expect(second.proposedProject.tracks.filter((track) => /counter/i.test(track.name))).toHaveLength(1);
    expect(project.tracks.filter((track) => /counter/i.test(track.name))).toHaveLength(0);
  });
});

describe('generatePattern', () => {
  const promptPattern = 'Only change bars 13–16. Add a piano arpeggio.';
  const promptKeep = 'Keep melody and bass. Add a piano arpeggio only in bars 13–16.';
  const range = { startBar: 13, endBar: 17 } as const;
  const chordPcs = [
    [2, 5, 9],
    [10, 2, 5],
    [5, 9, 0],
    [0, 4, 7]
  ];

  function fixtureWithHarmony(): MusicProject {
    const project = fixtureProject();
    return {
      ...project,
      tracks: project.tracks.map((track) => {
        if (track.id !== 'tr-piano') {
          return track;
        }
        return {
          ...track,
          midiData: {
            ...track.midiData,
            clips: track.midiData?.clips ?? [],
            chordProgression: ['Dm', 'Bb', 'F', 'C']
          }
        };
      })
    };
  }

  function patternProposal(overrides?: Partial<MusicalEditProposal>): MusicalEditProposal {
    return {
      explanation: 'Add a piano arpeggio to bars 13–16.',
      intent: 'scoped accompaniment pattern',
      scope: { barRange: range },
      constraints: [{ type: 'ONLY_CHANGE_BARS', barRange: range }],
      changes: [{
        kind: 'generatePattern',
        trackType: 'piano',
        patternType: 'arpeggiated',
        barRange: range
      }],
      ...overrides
    };
  }

  function pitchClassesByBar(project: MusicProject, trackId: string): number[][] {
    const track = project.tracks.find((entry) => entry.id === trackId)!;
    const buckets: number[][] = [[], [], [], []];
    for (const clip of getTrackClips(track)) {
      for (const note of clip.notes) {
        const abs = Math.floor(noteAbsStartBar(note.startTick, getClipStartBar(clip)));
        const index = abs - range.startBar;
        if (index < 0 || index >= 4) {
          continue;
        }
        const pc = ((note.pitch % 12) + 12) % 12;
        if (!buckets[index]!.includes(pc)) {
          buckets[index]!.push(pc);
        }
      }
    }
    return buckets;
  }

  function notesOutsideRange(project: MusicProject, trackId: string): number {
    const track = project.tracks.find((entry) => entry.id === trackId);
    if (!track) {
      return 0;
    }
    let count = 0;
    for (const clip of getTrackClips(track)) {
      for (const note of clip.notes) {
        const abs = noteAbsStartBar(note.startTick, getClipStartBar(clip));
        if (abs < range.startBar || abs >= range.endBar) {
          count += 1;
        }
      }
    }
    return count;
  }

  function createdPatternTracks(before: MusicProject, after: MusicProject): Track[] {
    const beforeIds = new Set(before.tracks.map((track) => track.id));
    return after.tracks.filter((track) => !beforeIds.has(track.id));
  }

  it('follows existing harmony inside the requested bars', () => {
    const project = fixtureWithHarmony();
    const preview = previewMusicalEdit(project, mergeProposalConstraints(promptPattern, project, patternProposal()));
    expect(preview.status).toBe('preview');
    expect(preview.mutations.some((mutation) => mutation.type === 'generatePattern')).toBe(true);
    const created = createdPatternTracks(project, preview.proposedProject);
    expect(created).toHaveLength(1);
    expect(created[0]!.name).toBe('Piano');
    expect(created[0]!.type).toBe('piano');
    const pcs = pitchClassesByBar(preview.proposedProject, created[0]!.id);
    pcs.forEach((barPcs, index) => {
      expect(barPcs.length).toBeGreaterThan(0);
      for (const pc of barPcs) {
        expect(chordPcs[index]).toContain(pc);
      }
    });
    expect(preview.diff.entries.some((entry) => /\+ Piano/.test(entry.summary))).toBe(true);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!))
      .toBe(trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!));
  });

  it('generates notes only inside ONLY_CHANGE_BARS', () => {
    const project = fixtureWithHarmony();
    const preview = previewMusicalEdit(project, mergeProposalConstraints(promptPattern, project, patternProposal()));
    const created = createdPatternTracks(project, preview.proposedProject)[0]!;
    for (const clip of getTrackClips(created)) {
      for (const note of clip.notes) {
        const abs = noteAbsStartBar(note.startTick, getClipStartBar(clip));
        expect(abs).toBeGreaterThanOrEqual(13);
        expect(abs).toBeLessThan(17);
      }
    }
    const originalPiano = preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!;
    expect(trackNoteSignature(originalPiano)).toBe(trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!));
    const introBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 1, endBar: 5 });
    const introAfter = trackNoteSignature(originalPiano, { startBar: 1, endBar: 5 });
    expect(introAfter).toBe(introBefore);
    expect(preview.proposal.constraints.some((row) => row.type === 'ONLY_CHANGE_BARS' && row.barRange?.startBar === 13)).toBe(true);
  });

  it('keeps melody and bass identical when requested', () => {
    const project = fixtureWithHarmony();
    const preview = previewMusicalEdit(project, mergeProposalConstraints(promptKeep, project, patternProposal({
      constraints: [
        { type: 'KEEP_MELODY' },
        { type: 'KEEP_BASS' },
        { type: 'ONLY_CHANGE_BARS', barRange: range }
      ]
    })));
    expect(preview.proposal.constraints.some((row) => row.type === 'KEEP_MELODY')).toBe(true);
    expect(preview.proposal.constraints.some((row) => row.type === 'KEEP_BASS')).toBe(true);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-melody')!))
      .toBe(trackNoteSignature(project.tracks.find((track) => track.id === 'tr-melody')!));
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-bass')!))
      .toBe(trackNoteSignature(project.tracks.find((track) => track.id === 'tr-bass')!));
    expect(preview.verification.every((row) => row.status !== 'FAILED')).toBe(true);
  });

  it('does not clone an existing counter melody', () => {
    const project = fixtureWithHarmony();
    const withCounter = previewMusicalEdit(project, mergeProposalConstraints(GOLDEN_PROMPT, project, goldenProposal())).proposedProject;
    const counterBefore = withCounter.tracks.filter((track) => /counter/i.test(track.name));
    expect(counterBefore).toHaveLength(1);
    const counterSig = trackNoteSignature(counterBefore[0]!);
    const preview = previewMusicalEdit(withCounter, mergeProposalConstraints(promptPattern, withCounter, patternProposal({
      changes: [
        { kind: 'addCounterMelody' },
        { kind: 'generatePattern', trackType: 'piano', patternType: 'arpeggiated', barRange: range }
      ]
    })));
    expect(preview.proposal.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
    expect(preview.mutations.some((mutation) => mutation.type === 'addCounterMelody')).toBe(false);
    expect(preview.proposedProject.tracks.filter((track) => /counter/i.test(track.name))).toHaveLength(1);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => /counter/i.test(track.name))!)).toBe(counterSig);
  });

  it('leaves previously accepted drum and counter edits in the baseline', () => {
    const initial = fixtureWithHarmony();
    const afterA = previewMusicalEdit(initial, mergeProposalConstraints(GOLDEN_PROMPT, initial, goldenProposal())).proposedProject;
    const drumsEdit: MusicalEditProposal = {
      explanation: 'Double drum density in bars 17–24.',
      intent: 'denser drums',
      scope: { roles: ['drums'] },
      constraints: [],
      changes: [{ kind: 'changeDensity', density: 'busier', trackId: 'tr-drums', barRange: { startBar: 13, endBar: 17 } }]
    };
    const afterB = previewMusicalEdit(afterA, mergeProposalConstraints('Keep the melody exactly as it is. Make the drums twice as dense in bars 13–16.', afterA, drumsEdit)).proposedProject;
    const drumsSig = trackNoteSignature(afterB.tracks.find((track) => track.id === 'tr-drums')!);
    const counterSig = trackNoteSignature(afterB.tracks.find((track) => /counter/i.test(track.name))!);
    const preview = previewMusicalEdit(afterB, mergeProposalConstraints(promptPattern, afterB, patternProposal()));
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-drums')!)).toBe(drumsSig);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => /counter/i.test(track.name))!)).toBe(counterSig);
  });

  it('fails ONLY_CHANGE_BARS when notes appear outside the range', () => {
    const project = fixtureWithHarmony();
    const preview = previewMusicalEdit(project, mergeProposalConstraints(promptPattern, project, patternProposal()));
    const piano = preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!;
    const clips = getTrackClips(piano).map((clip) => (
      clip.startBar === 1
        ? {
          ...clip,
          notes: [...clip.notes, { id: 'leak', pitch: 90, startTick: 0, durationTicks: 120, velocity: 90, channel: 0 }]
        }
        : clip
    ));
    const leaked: MusicProject = {
      ...preview.proposedProject,
      tracks: preview.proposedProject.tracks.map((track) => {
        if (track.id !== 'tr-piano') {
          return track;
        }
        return { ...track, midiData: { ...track.midiData, clips } };
      })
    };
    const reports = verifyConstraints(project, leaked, preview.proposal.constraints);
    expect(reports.some((row) => row.constraint.type === 'ONLY_CHANGE_BARS' && row.status === 'FAILED')).toBe(true);
  });

  it('creates a Guitar track with the canonical name when Piano already exists', () => {
    const project = fixtureWithHarmony();
    const guitar = previewMusicalEdit(project, mergeProposalConstraints(promptPattern, project, patternProposal({
      explanation: 'Add a guitar arpeggio to bars 13–16.',
      changes: [{
        kind: 'generatePattern',
        targetMode: 'create',
        trackType: 'guitar',
        trackName: 'Shredmaster 9000',
        patternType: 'arpeggiated',
        barRange: range
      }]
    })));
    const created = createdPatternTracks(project, guitar.proposedProject);
    expect(created).toHaveLength(1);
    expect(created[0]!.type).toBe('guitar');
    expect(created[0]!.name).toBe('Guitar');
    expect(created[0]!.id).toBe('tr-pat-guitar-13-17');
    expect(guitar.diff.entries.some((entry) => /\+ Guitar/.test(entry.summary))).toBe(true);
    expect(guitar.proposedProject.tracks.filter((track) => track.id === 'tr-piano')).toHaveLength(1);
    expect(trackNoteSignature(guitar.proposedProject.tracks.find((track) => track.id === 'tr-piano')!))
      .toBe(trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!));
    expect(notesOutsideRange(guitar.proposedProject, created[0]!.id)).toBe(0);
  });

  it('reuses an existing target track when trackId or reuse+trackType is set', () => {
    const project = fixtureWithHarmony();
    const byId = previewMusicalEdit(project, mergeProposalConstraints(
      'Add an arpeggio to the existing Piano track.',
      project,
      patternProposal({
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackId: 'tr-piano',
          patternType: 'arpeggiated',
          barRange: range
        }]
      })
    ));
    expect(byId.mutations.some((mutation) => mutation.type === 'generatePattern' && mutation.trackId === 'tr-piano')).toBe(true);
    expect(createdPatternTracks(project, byId.proposedProject)).toHaveLength(0);
    expect(byId.proposedProject.tracks.filter((track) => track.type === 'piano')).toHaveLength(1);

    const byType = previewMusicalEdit(project, mergeProposalConstraints(
      'Add an arpeggio to the existing Piano.',
      project,
      patternProposal({
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackType: 'piano',
          patternType: 'arpeggiated',
          barRange: range
        }]
      })
    ));
    expect(byType.mutations.some((mutation) => mutation.type === 'generatePattern' && mutation.trackId === 'tr-piano')).toBe(true);
    expect(createdPatternTracks(project, byType.proposedProject)).toHaveLength(0);
  });

  it('is deterministic for the same project and mutation', () => {
    const project = fixtureWithHarmony();
    const compiled = compileProposal(mergeProposalConstraints(promptPattern, project, patternProposal()), project);
    const first = applyMutations(project, compiled);
    const second = applyMutations(project, compiled);
    const createdId = compiled[0] && compiled[0].type === 'generatePattern' ? compiled[0].trackId : '';
    expect(createdId).toBe('tr-pat-piano-13-17');
    expect(trackNoteSignature(first.tracks.find((track) => track.id === createdId)!))
      .toBe(trackNoteSignature(second.tracks.find((track) => track.id === createdId)!));
  });

  it('lets mocked Gemini and Claude express the same generatePattern mutation', async () => {
    const project = fixtureWithHarmony();
    const raw = patternProposal();
    function mockPlanner(id: PlannerProvider['id']): PlannerProvider {
      return {
        id,
        label: id,
        defaultModel: 'mock',
        capabilities: { structuredOutput: true },
        isConfigured: () => true,
        async plan(): Promise<PlannerResult> {
          return { proposal: parseMusicalEditProposal(raw) };
        }
      };
    }
    const gemini = await mockPlanner('gemini').plan({
      prompt: promptPattern,
      context: {
        name: project.name,
        bpm: project.bpm,
        key: project.key,
        timeSignature: project.timeSignature,
        durationBars: 16,
        arrangement: [],
        tracks: [],
        selectedTrackIds: [],
        selectedClipIds: [],
        constraints: []
      }
    });
    const claude = await mockPlanner('anthropic').plan({
      prompt: promptPattern,
      context: {
        name: project.name,
        bpm: project.bpm,
        key: project.key,
        timeSignature: project.timeSignature,
        durationBars: 16,
        arrangement: [],
        tracks: [],
        selectedTrackIds: [],
        selectedClipIds: [],
        constraints: []
      }
    });
    expect(gemini.proposal.changes[0]?.kind).toBe('generatePattern');
    expect(claude.proposal.changes[0]?.kind).toBe('generatePattern');
    expect(gemini.proposal.changes[0]?.patternType).toBe(claude.proposal.changes[0]?.patternType);
    const previewG = previewMusicalEdit(project, mergeProposalConstraints(promptPattern, project, gemini.proposal));
    const previewC = previewMusicalEdit(project, mergeProposalConstraints(promptPattern, project, claude.proposal));
    const createdG = createdPatternTracks(project, previewG.proposedProject)[0]!;
    const createdC = createdPatternTracks(project, previewC.proposedProject)[0]!;
    expect(createdG.name).toBe('Piano');
    expect(trackNoteSignature(createdG)).toBe(trackNoteSignature(createdC));
    expect(trackNoteSignature(previewG.proposedProject.tracks.find((track) => track.id === 'tr-piano')!))
      .toBe(trackNoteSignature(previewC.proposedProject.tracks.find((track) => track.id === 'tr-piano')!));
  });

  it('still drops leaked addCounterMelody and historical bars 17–24', () => {
    const project = fixtureWithHarmony();
    const leaking: MusicalEditProposal = {
      explanation: 'Add a piano arpeggio to bars 13–16.',
      intent: 'piano arpeggio',
      scope: { barRange: { startBar: 17, endBar: 25 } },
      constraints: [
        { type: 'KEEP_MELODY' },
        { type: 'KEEP_BASS' },
        { type: 'ONLY_CHANGE_BARS', barRange: { startBar: 17, endBar: 25 } }
      ],
      changes: [
        { kind: 'addCounterMelody' },
        { kind: 'generatePattern', trackType: 'piano', patternType: 'arpeggiated', barRange: range }
      ]
    };
    const preview = previewMusicalEdit(project, mergeProposalConstraints(promptPattern, project, leaking));
    expect(preview.proposal.changes.some((change) => change.kind === 'addCounterMelody')).toBe(false);
    expect(preview.mutations.some((mutation) => mutation.type === 'addCounterMelody')).toBe(false);
    const onlyBars = preview.proposal.constraints.filter((row) => row.type === 'ONLY_CHANGE_BARS');
    expect(onlyBars).toHaveLength(1);
    expect(onlyBars[0]?.barRange).toEqual(range);
    expect(preview.proposedProject.tracks.filter((track) => /counter/i.test(track.name))).toHaveLength(0);
  });

  it('creates a separate Piano when the user adds a piano arpeggio beside an existing Piano', () => {
    const project = fixtureWithHarmony();
    const original = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!);
    const preview = previewMusicalEdit(project, mergeProposalConstraints(
      'Add a piano arpeggio',
      project,
      patternProposal({
        explanation: 'Add a piano arpeggio.',
        changes: [{
          kind: 'generatePattern',
          targetMode: 'create',
          trackType: 'piano',
          trackId: 'tr-piano',
          trackName: 'LLM Piano Name',
          patternType: 'arpeggiated',
          barRange: range
        }]
      })
    ));
    const created = createdPatternTracks(project, preview.proposedProject);
    expect(created).toHaveLength(1);
    expect(created[0]!.name).toBe('Piano');
    expect(created[0]!.type).toBe('piano');
    expect(created[0]!.id).not.toBe('tr-piano');
    expect(preview.proposedProject.tracks.filter((track) => track.type === 'piano')).toHaveLength(2);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!)).toBe(original);
    expect(preview.diff.entries.some((entry) => /\+ Piano/.test(entry.summary))).toBe(true);
  });

  it('reuses Acoustic Grand Piano by trackType piano, not by display name', () => {
    const project = fixtureWithHarmony();
    const named: MusicProject = {
      ...project,
      tracks: project.tracks.map((track) => (
        track.id === 'tr-piano' ? { ...track, name: 'Acoustic Grand Piano' } : track
      ))
    };
    const before = trackNoteSignature(named.tracks.find((track) => track.id === 'tr-piano')!);
    const preview = previewMusicalEdit(named, mergeProposalConstraints(
      'Add an arpeggio to the existing Piano',
      named,
      patternProposal({
        explanation: 'Add an arpeggio to the existing Piano.',
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackType: 'piano',
          trackName: 'Piano',
          patternType: 'arpeggiated',
          barRange: range
        }]
      })
    ));
    expect(preview.status).toBe('preview');
    expect(createdPatternTracks(named, preview.proposedProject)).toHaveLength(0);
    expect(preview.mutations.some((mutation) => mutation.type === 'generatePattern' && mutation.trackId === 'tr-piano')).toBe(true);
    expect(preview.proposedProject.tracks.filter((track) => track.type === 'piano')).toHaveLength(1);
    expect(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!.name).toBe('Acoustic Grand Piano');
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!)).not.toBe(before);
  });

  it('reuses the existing Piano when the user adds an arpeggio to the existing Piano', () => {
    const project = fixtureWithHarmony();
    const preview = previewMusicalEdit(project, mergeProposalConstraints(
      'Add an arpeggio to the existing Piano',
      project,
      patternProposal({
        explanation: 'Add an arpeggio to the existing Piano.',
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackType: 'piano',
          patternType: 'arpeggiated',
          barRange: range
        }]
      })
    ));
    expect(createdPatternTracks(project, preview.proposedProject)).toHaveLength(0);
    expect(preview.mutations.some((mutation) => mutation.type === 'generatePattern' && mutation.trackId === 'tr-piano')).toBe(true);
    expect(preview.proposedProject.tracks.filter((track) => track.type === 'piano')).toHaveLength(1);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 13, endBar: 17 }))
      .not.toBe(trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 13, endBar: 17 }));
  });

  it('does not reuse Rhodes when the request reuses piano', () => {
    const project = fixtureWithHarmony();
    const withRhodes: MusicProject = {
      ...project,
      tracks: [
        ...project.tracks.filter((track) => track.id !== 'tr-piano'),
        {
          ...project.tracks.find((track) => track.id === 'tr-piano')!,
          id: 'tr-rhodes',
          name: 'Rhodes',
          type: 'electric_piano'
        }
      ]
    };
    const rhodesBefore = trackNoteSignature(withRhodes.tracks.find((track) => track.id === 'tr-rhodes')!);
    const preview = previewMusicalEdit(withRhodes, mergeProposalConstraints(
      'Add an arpeggio to the existing Piano',
      withRhodes,
      patternProposal({
        explanation: 'Add an arpeggio to the existing Piano.',
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackType: 'piano',
          patternType: 'arpeggiated',
          barRange: range
        }]
      })
    ));
    expect(preview.mutations).toHaveLength(0);
    expect(createdPatternTracks(withRhodes, preview.proposedProject)).toHaveLength(0);
    expect(preview.proposedProject.tracks.some((track) => track.type === 'piano')).toBe(false);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-rhodes')!)).toBe(rhodesBefore);
  });

  it('does not treat Rhodes or electric piano as Piano', () => {
    const project = fixtureWithHarmony();
    const withRhodes: MusicProject = {
      ...project,
      tracks: [
        ...project.tracks.filter((track) => track.id !== 'tr-piano'),
        {
          ...project.tracks.find((track) => track.id === 'tr-piano')!,
          id: 'tr-rhodes',
          name: 'Rhodes',
          type: 'electric_piano'
        }
      ]
    };
    const preview = previewMusicalEdit(withRhodes, mergeProposalConstraints(
      'Add a piano arpeggio',
      withRhodes,
      patternProposal()
    ));
    const created = createdPatternTracks(withRhodes, preview.proposedProject);
    expect(created).toHaveLength(1);
    expect(created[0]!.name).toBe('Piano');
    expect(created[0]!.type).toBe('piano');
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-rhodes')!))
      .toBe(trackNoteSignature(withRhodes.tracks.find((track) => track.id === 'tr-rhodes')!));
  });

  it('stamps generatePattern barRange from the current request when the planner omits it', () => {
    const project = fixtureWithHarmony();
    const merged = mergeProposalConstraints(
      'Add a piano arpeggio in bars 13–16.',
      project,
      patternProposal({
        scope: {},
        constraints: [],
        changes: [{
          kind: 'generatePattern',
          targetMode: 'create',
          trackType: 'piano',
          patternType: 'arpeggiated'
        }]
      })
    );
    expect(merged.changes.find((change) => change.kind === 'generatePattern')?.barRange).toEqual(range);
  });

  it('reuses Acoustic Grand Piano by trackId with content only in bars 17–20', () => {
    const project = fixtureWithHarmony();
    const named: MusicProject = {
      ...project,
      durationBars: 24,
      arrangement: [
        ...project.arrangement,
        { id: 'sec-late', type: 'verse', startBar: 17, length: 8 }
      ],
      tracks: project.tracks.map((track) => (
        track.id === 'tr-piano' ? { ...track, name: 'Acoustic Grand Piano' } : track
      ))
    };
    const reuseRange = { startBar: 17, endBar: 21 } as const;
    const melodyBefore = trackNoteSignature(named.tracks.find((track) => track.id === 'tr-melody')!);
    const bassBefore = trackNoteSignature(named.tracks.find((track) => track.id === 'tr-bass')!);
    const drumsBefore = trackNoteSignature(named.tracks.find((track) => track.id === 'tr-drums')!);
    const introBefore = trackNoteSignature(named.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 1, endBar: 5 });
    const preview = previewMusicalEdit(named, mergeProposalConstraints(
      'Add an arpeggio to the existing Piano in bars 17–20.',
      named,
      patternProposal({
        explanation: 'Add an arpeggio to the existing piano.',
        scope: { barRange: reuseRange },
        constraints: [],
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackId: 'tr-piano',
          trackType: 'piano',
          patternType: 'arpeggiated',
          barRange: reuseRange
        }]
      })
    ));
    expect(preview.status).toBe('preview');
    expect(createdPatternTracks(named, preview.proposedProject)).toHaveLength(0);
    expect(preview.mutations.some((mutation) => mutation.type === 'generatePattern' && mutation.trackId === 'tr-piano' && !('createTrack' in mutation && mutation.createTrack))).toBe(true);
    const piano = preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!;
    expect(piano.name).toBe('Acoustic Grand Piano');
    expect(preview.proposedProject.tracks.filter((track) => track.type === 'piano')).toHaveLength(1);
    let generated = 0;
    for (const clip of getTrackClips(piano)) {
      for (const note of clip.notes) {
        if (typeof note.id !== 'string' || !/^p\d+_/.test(note.id)) {
          continue;
        }
        const abs = noteAbsStartBar(note.startTick, getClipStartBar(clip));
        expect(abs).toBeGreaterThanOrEqual(17);
        expect(abs).toBeLessThan(21);
        generated += 1;
      }
    }
    expect(generated).toBeGreaterThan(0);
    expect(trackNoteSignature(piano, { startBar: 1, endBar: 5 })).toBe(introBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-melody')!)).toBe(melodyBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-bass')!)).toBe(bassBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-drums')!)).toBe(drumsBefore);
  });

  it('does not guess among multiple piano tracks without trackId', () => {
    const project = fixtureWithHarmony();
    const original = project.tracks.find((track) => track.id === 'tr-piano')!;
    const withTwo: MusicProject = {
      ...project,
      tracks: [
        ...project.tracks,
        { ...original, id: 'tr-piano-2', name: 'Piano 2' }
      ]
    };
    const firstBefore = trackNoteSignature(withTwo.tracks.find((track) => track.id === 'tr-piano')!);
    const secondBefore = trackNoteSignature(withTwo.tracks.find((track) => track.id === 'tr-piano-2')!);
    const preview = previewMusicalEdit(withTwo, mergeProposalConstraints(
      'Add an arpeggio to the existing Piano',
      withTwo,
      patternProposal({
        changes: [{
          kind: 'generatePattern',
          targetMode: 'reuse',
          trackType: 'piano',
          patternType: 'arpeggiated',
          barRange: range
        }]
      })
    ));
    expect(preview.status).toBe('invalid');
    expect(preview.mutations).toHaveLength(0);
    expect(createdPatternTracks(withTwo, preview.proposedProject)).toHaveLength(0);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!)).toBe(firstBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano-2')!)).toBe(secondBefore);
  });

  it('writes GM kit pitches for drums generatePattern so the drum roll can show hits', () => {
    const preview = previewMusicalEdit(fixtureProject(), {
      explanation: 'Add a lofi drum groove.',
      intent: 'drums',
      scope: { barRange: range },
      constraints: [{ type: 'ONLY_CHANGE_BARS', barRange: range }],
      changes: [{
        kind: 'generatePattern',
        trackType: 'drums',
        patternType: 'rhythmic',
        barRange: range
      }]
    });
    expect(preview.status).toBe('preview');
    const drums = preview.proposedProject.tracks.find((track) => track.type === 'drums');
    expect(drums).toBeTruthy();
    const pitches = new Set(
      getTrackClips(drums!).flatMap((clip) => clip.notes.map((entry) => entry.pitch))
    );
    expect([...pitches].every((pitch) => (DEFAULT_DRUM_LANE_MIDIS as readonly number[]).includes(pitch))).toBe(true);
    expect(pitches.has(36)).toBe(true);
    expect(pitches.has(38)).toBe(true);
    expect(pitches.has(42)).toBe(true);
    expect(pitches.has(60)).toBe(false);
  });
});

describe('generatePattern absolute bar timing', () => {
  const prompt = 'Only change bars 13–16. Add a piano arpeggio.';

  function patternOnsets(project: MusicProject, trackId: string): number[] {
    const track = project.tracks.find((entry) => entry.id === trackId);
    if (!track) {
      return [];
    }
    const onsets: number[] = [];
    for (const clip of getTrackClips(track)) {
      for (const note of clip.notes) {
        if (typeof note.id === 'string' && /^p\d+_/.test(note.id)) {
          onsets.push(noteTimelineStartBars(clip, note));
        }
      }
    }
    return onsets.sort((a, b) => a - b);
  }

  function sectionalPianoProject(): MusicProject {
    const project = fixtureProject();
    return {
      ...project,
      durationBars: 32,
      arrangement: [
        { id: 'sec-intro', type: 'intro', startBar: 1, length: 14 },
        { id: 'sec-verse', type: 'verse', startBar: 15, length: 18 }
      ],
      tracks: project.tracks.map((track) => {
        if (track.id !== 'tr-piano') {
          return track;
        }
        return namedTrack('tr-piano', 'Rhodes', 'piano', [
          {
            sectionId: 'sec-intro',
            section: 'intro',
            startBar: 1,
            length: 14,
            notes: [note('early', 60, 0, 480), note('pre', 64, 1920, 480)]
          },
          {
            sectionId: 'sec-verse',
            section: 'verse',
            startBar: 15,
            length: 16,
            notes: [note('v1', 60, 0, 1920), note('v2', 64, 3840, 1920)]
          }
        ]);
      })
    };
  }

  function proposalForRange(startBar: number, endBar: number): MusicalEditProposal {
    return {
      explanation: `Add a piano arpeggio to bars ${startBar}–${endBar - 1}.`,
      intent: 'scoped accompaniment pattern',
      scope: { barRange: { startBar, endBar } },
      constraints: [{ type: 'ONLY_CHANGE_BARS', barRange: { startBar, endBar } }],
      changes: [{
        kind: 'generatePattern',
        trackType: 'piano',
        patternType: 'arpeggiated',
        barRange: { startBar, endBar }
      }]
    };
  }

  function assertRange(project: MusicProject, startBar: number, endBar: number): void {
    const preview = previewMusicalEdit(
      project,
      mergeProposalConstraints(
        `Only change bars ${startBar}–${endBar - 1}. Add a piano arpeggio.`,
        project,
        proposalForRange(startBar, endBar)
      )
    );
    expect(preview.status).toBe('preview');
    const createdId = `tr-pat-piano-${startBar}-${endBar}`;
    const piano = preview.proposedProject.tracks.find((track) => track.id === createdId)!;
    expect(piano.name).toBe('Piano');
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!))
      .toBe(trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!));
    const generated: Array<{ bar: number; onset: number }> = [];
    for (const clip of getTrackClips(piano)) {
      for (const note of clip.notes) {
        if (typeof note.id !== 'string' || !/^p\d+_/.test(note.id)) {
          continue;
        }
        const onset = noteTimelineStartBars(clip, note);
        generated.push({ bar: Math.floor(onset) + 1, onset });
      }
    }
    expect(generated.length).toBeGreaterThan(0);
    const bars = [...new Set(generated.map((row) => row.bar))].sort((a, b) => a - b);
    expect(Math.min(...generated.map((row) => row.onset))).toBeGreaterThanOrEqual(startBar - 1);
    expect(Math.max(...generated.map((row) => row.onset))).toBeLessThan(endBar - 1 + 0.999);
    expect(generated.every((row) => row.bar >= startBar && row.bar < endBar)).toBe(true);
    expect(generated.some((row) => row.bar < startBar)).toBe(false);
    expect(generated.some((row) => row.bar >= endBar)).toBe(false);
    expect(Math.min(...generated.map((row) => row.bar))).toBe(startBar);
    expect(Math.max(...generated.map((row) => row.bar))).toBe(endBar - 1);
    expect(bars).toEqual(Array.from({ length: endBar - startBar }, (_, index) => startBar + index));
    expect(preview.diff.entries.some((entry) => entry.summary.includes(`bars ${startBar}–${endBar - 1}`))).toBe(true);
  }

  it('places arpeggio MIDI in absolute bars 13–16 on a sectional Rhodes clip layout', () => {
    const project = sectionalPianoProject();
    const melodyBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-melody')!);
    const bassBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-bass')!);
    const drumsBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-drums')!);
    const introBefore = trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!, { startBar: 1, endBar: 5 });
    const preview = previewMusicalEdit(project, mergeProposalConstraints(prompt, project, proposalForRange(13, 17)));
    const created = preview.proposedProject.tracks.find((track) => track.id === 'tr-pat-piano-13-17')!;
    expect(created.name).toBe('Piano');
    const onsets = patternOnsets(preview.proposedProject, created.id);
    expect(onsets.length).toBeGreaterThan(0);
    expect(Math.min(...onsets)).toBeGreaterThanOrEqual(12);
    expect(Math.min(...onsets)).toBeLessThan(13);
    expect(onsets.every((onset) => onset >= 12 && onset < 16)).toBe(true);
    const bars = [...new Set(onsets.map((onset) => Math.floor(onset) + 1))].sort((a, b) => a - b);
    expect(bars[0]).toBe(13);
    expect(bars[bars.length - 1]).toBe(16);
    expect(bars).toEqual([13, 14, 15, 16]);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-melody')!)).toBe(melodyBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-bass')!)).toBe(bassBefore);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-drums')!)).toBe(drumsBefore);
    const rhodes = preview.proposedProject.tracks.find((track) => track.id === 'tr-piano')!;
    expect(trackNoteSignature(rhodes)).toBe(trackNoteSignature(project.tracks.find((track) => track.id === 'tr-piano')!));
    expect(trackNoteSignature(rhodes, { startBar: 1, endBar: 5 })).toBe(introBefore);
    expect(preview.diff.entries.some((entry) => /bars 13–16/.test(entry.summary))).toBe(true);
    expect(preview.diff.entries.some((entry) => /\+ Piano/.test(entry.summary))).toBe(true);
    expect(preview.diff.entries.some((entry) => /bars 17/.test(entry.summary))).toBe(false);
  });

  it('begins at the requested absolute bar for 1–4, 13–16, and 25–28', () => {
    const project = sectionalPianoProject();
    assertRange(project, 1, 5);
    assertRange(project, 13, 17);
    assertRange(project, 25, 29);
  });
});

describe('planner provider switching', () => {
  function mockPlanner(id: PlannerProvider['id'], proposal: MusicalEditProposal): PlannerProvider {
    return {
      id,
      label: id,
      defaultModel: 'mock',
      capabilities: { structuredOutput: true },
      isConfigured: () => true,
      async plan(_request: PlannerRequest): Promise<PlannerResult> {
        return { proposal: parseMusicalEditProposal(proposal) };
      }
    };
  }

  it('runs two providers against the same MusicProject after reject', async () => {
    const project = fixtureProject();
    const gemini = mockPlanner('gemini', goldenProposal());
    const claude = mockPlanner('anthropic', {
      ...goldenProposal(),
      explanation: 'Claude darker chorus'
    });
    const request: PlannerRequest = {
      prompt: GOLDEN_PROMPT,
      context: {
        name: project.name,
        bpm: project.bpm,
        key: project.key,
        timeSignature: project.timeSignature,
        durationBars: 16,
        arrangement: project.arrangement.map((s) => ({
          id: s.id,
          type: s.type,
          startBar: s.startBar,
          endBar: s.startBar + s.length,
          length: s.length
        })),
        tracks: [],
        selectedTrackIds: [],
        selectedClipIds: [],
        constraints: extractConstraintsFromPrompt(GOLDEN_PROMPT, project)
      }
    };
    const a = await gemini.plan(request);
    const previewA = previewMusicalEdit(project, mergeProposalConstraints(GOLDEN_PROMPT, project, a.proposal));
    expect(previewA.status).toBe('preview');
    const b = await claude.plan(request);
    const previewB = previewMusicalEdit(project, mergeProposalConstraints(GOLDEN_PROMPT, project, b.proposal));
    expect(previewB.status).toBe('preview');
    expect(project.bpm).toBe(96);
    expect(previewA.proposedProject.id).toBe(project.id);
    expect(previewB.proposedProject.id).toBe(project.id);
  });
});

describe('music-ops engine boundary', () => {
  it('does not import planner provider SDKs', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../src/music-ops');
    const files = readdirSync(root).filter((name) => name.endsWith('.ts'));
    for (const file of files) {
      const text = readFileSync(join(root, file), 'utf8');
      expect(text).not.toMatch(/@anthropic-ai\/sdk/);
      expect(text).not.toMatch(/generativelanguage\.googleapis/);
      expect(text).not.toMatch(/openai\.com/);
      expect(text).not.toMatch(/airouter\.in/);
      expect(text).not.toMatch(/ai\/planner\/providers/);
      expect(text).not.toMatch(/applyActionsToProject/);
      expect(text).not.toMatch(/projectComposer/);
    }
  });

  it('gates mutating copilot note tools in dawToolExecutor', () => {
    const text = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/renderer/services/dawToolExecutor.ts'),
      'utf8'
    );
    expect(text).toMatch(/Musical edits go through the chat Accept\/Reject loop/);
    for (const name of ['generateMIDI', 'editClipNotes', 'replaceClipNotes', 'regenerateRange', 'regenerateTrackLayer', 'createTrack']) {
      expect(text).toContain(name);
    }
  });
});
