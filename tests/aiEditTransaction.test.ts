import { describe, expect, it, beforeEach } from 'vitest';

import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { previewMusicalEdit, mergeUiSelectionIntoProposal } from '../src/music-ops/pipeline';
import { buildEditContext, formatEditContextForPlanner } from '../src/music-ops/context';
import { compileProposal, CompileProposalError } from '../src/music-ops/compile';
import { fingerprintProject, shouldMarkProposalStale } from '../src/music-ops/fingerprint';
import { cloneProject, trackNoteSignature } from '../src/music-ops/notes';
import { parseMusicalEditProposal } from '../src/music-ops/schema';
import { applyMutations } from '../src/music-ops/apply';
import { resolveClipNotes } from '../src/common/patterns';
import { buildProposalCardSummary, describeExecutedMutation } from '../src/music-ops/proposalSummary';
import type { MusicalEditProposal } from '../src/music-ops/types';
import { projectHistory, snapshotCommand } from '../src/services/projectHistory';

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

function punchierChorusProposal(): MusicalEditProposal {
  return {
    id: 'hardcoded-punchier',
    explanation: 'Make chorus punchier',
    intent: 'louder chorus drums and bass',
    scope: {
      sectionTypes: ['chorus'],
      barRange: { startBar: 13, endBar: 17 },
      trackIds: ['tr-drums', 'tr-bass']
    },
    constraints: [{ type: 'KEEP_MELODY' }],
    changes: [
      {
        kind: 'modifyNotes',
        trackId: 'tr-drums',
        barRange: { startBar: 13, endBar: 17 },
        velocityDelta: 12
      },
      {
        kind: 'modifyNotes',
        trackId: 'tr-bass',
        barRange: { startBar: 13, endBar: 17 },
        velocityDelta: 8
      }
    ]
  };
}

describe('hardcoded AI edit transaction', () => {
  beforeEach(() => {
    projectHistory.clear();
  });

  it('clones, applies, verifies, diffs, rejects without history, accepts once, then undoes', () => {
    const project = fixtureProject();
    const beforeJson = JSON.stringify(project);
    const beforeFingerprint = fingerprintProject(project);

    const preview = previewMusicalEdit(project, punchierChorusProposal());
    expect(preview.status).toBe('preview');
    expect(JSON.stringify(project)).toBe(beforeJson);
    expect(fingerprintProject(project)).toBe(beforeFingerprint);
    expect(preview.baseFingerprint).toBe(beforeFingerprint);
    expect(preview.mutations.every((mutation) => mutation.source === 'ai')).toBe(true);
    expect(preview.mutations.map((mutation) => mutation.operationId)).toEqual([
      'hardcoded-punchier-op-1',
      'hardcoded-punchier-op-2'
    ]);
    expect(preview.affected.trackIds.sort()).toEqual(['tr-bass', 'tr-drums']);
    expect(preview.affected.barRange).toEqual({ startBar: 13, endBar: 17 });

    const drumsAfter = getTrackClips(preview.proposedProject.tracks.find((track) => track.id === 'tr-drums')!)[0]!;
    expect(drumsAfter.notes[0]!.velocity).toBe(112);
    expect(trackNoteSignature(preview.proposedProject.tracks.find((track) => track.id === 'tr-melody')!)).toBe(
      trackNoteSignature(project.tracks.find((track) => track.id === 'tr-melody')!)
    );

    const summary = buildProposalCardSummary(
      project,
      preview.proposedProject,
      preview.proposal,
      preview.mutations,
      preview.affected,
      'Make the chorus punchier'
    );
    expect(summary.changing.map((item) => item.trackName)).toEqual(expect.arrayContaining(['Drums', 'Bass']));
    expect(summary.changing.some((item) => item.description.toLowerCase().includes('velocity'))).toBe(true);
    expect(summary.keeping).toContain('Lead melody');
    expect(summary.keeping).toEqual(expect.arrayContaining(['Intro', 'Verse']));
    expect(summary.clipsAffected).toBeGreaterThan(0);
    expect(summary.changing.length === 0 && summary.clipsAffected === 0).toBe(false);

    expect(projectHistory.getState().canUndo).toBe(false);

    const rejected = cloneProject(project);
    expect(fingerprintProject(rejected)).toBe(beforeFingerprint);
    expect(projectHistory.getState().canUndo).toBe(false);

    const committed = projectHistory.execute(
      snapshotCommand('AI: Make chorus punchier', project, preview.proposedProject),
      project
    );
    expect(fingerprintProject(committed)).toBe(fingerprintProject(preview.proposedProject));
    expect(projectHistory.getState().past).toHaveLength(0);
    expect(projectHistory.getState().canUndo).toBe(true);
    expect(projectHistory.getState().current?.label).toBe('AI: Make chorus punchier');

    const undone = projectHistory.undo(committed);
    expect(undone).not.toBeNull();
    expect(fingerprintProject(undone!)).toBe(beforeFingerprint);
    expect(getTrackClips(undone!.tracks.find((track) => track.id === 'tr-drums')!)[0]!.notes[0]!.velocity).toBe(100);
  });

  it('treats compiled no-ops as clarification, not keepable preview', () => {
    const project = fixtureProject();
    const preview = previewMusicalEdit(project, {
      explanation: 'Punchier chorus',
      intent: 'louder',
      scope: { sectionTypes: ['chorus'], barRange: { startBar: 20, endBar: 24 } },
      constraints: [],
      changes: [{
        kind: 'modifyNotes',
        trackId: 'tr-drums',
        barRange: { startBar: 20, endBar: 24 },
        velocityDelta: 12
      }]
    });
    expect(preview.status).toBe('clarification');
    expect(preview.mutations).toHaveLength(0);
    expect(fingerprintProject(preview.proposedProject)).toBe(fingerprintProject(project));
    expect(preview.affected.clipIds).toHaveLength(0);
  });

  it('does not mark a proposal stale during its own commit', () => {
    const project = fixtureProject();
    const preview = previewMusicalEdit(project, punchierChorusProposal());
    expect(shouldMarkProposalStale(
      true,
      { status: 'preview', baseFingerprint: preview.baseFingerprint },
      fingerprintProject(preview.proposedProject)
    )).toBe(false);
    expect(shouldMarkProposalStale(
      false,
      { status: 'preview', baseFingerprint: preview.baseFingerprint },
      fingerprintProject(preview.proposedProject)
    )).toBe(true);
  });

  it('treats vague empty proposals as clarification, not invalid', () => {
    const project = fixtureProject();
    const preview = previewMusicalEdit(project, {
      explanation: 'Which tracks and section should I change?',
      intent: 'unclear',
      scope: {},
      constraints: [],
      changes: [],
      needsClarification: true
    });
    expect(preview.status).toBe('clarification');
    expect(preview.mutations).toHaveLength(0);
    expect(fingerprintProject(preview.proposedProject)).toBe(fingerprintProject(project));
  });

  it('keeps existing notes on addNotes and replaces on replaceNotes', () => {
    const project = fixtureProject();
    const added = previewMusicalEdit(project, {
      explanation: 'Add a ghost snare',
      intent: 'add note',
      scope: { trackIds: ['tr-drums'], barRange: { startBar: 13, endBar: 17 } },
      constraints: [],
      changes: [{
        kind: 'addNotes',
        trackId: 'tr-drums',
        barRange: { startBar: 13, endBar: 17 },
        notes: [note('ghost', 38, 240, 120, 40)]
      }]
    });
    expect(added.status).toBe('preview');
    const addedClip = getTrackClips(added.proposedProject.tracks.find((track) => track.id === 'tr-drums')!)[0]!;
    expect(addedClip.notes.some((entry) => entry.id === 'd1')).toBe(true);
    expect(addedClip.notes.some((entry) => entry.id === 'ghost')).toBe(true);

    const replaced = previewMusicalEdit(project, {
      explanation: 'Replace drum hits',
      intent: 'replace notes',
      scope: { trackIds: ['tr-drums'], barRange: { startBar: 13, endBar: 17 } },
      constraints: [],
      changes: [{
        kind: 'replaceNotes',
        trackId: 'tr-drums',
        barRange: { startBar: 13, endBar: 17 },
        notes: [note('new-kick', 36, 0, 240, 110)]
      }]
    });
    expect(replaced.status).toBe('preview');
    const replacedClip = getTrackClips(replaced.proposedProject.tracks.find((track) => track.id === 'tr-drums')!)[0]!;
    expect(replacedClip.notes.map((entry) => entry.id)).toEqual(['new-kick']);
  });

  it('marks a later musical change as a different fingerprint', () => {
    const project = fixtureProject();
    const preview = previewMusicalEdit(project, punchierChorusProposal());
    const edited = {
      ...project,
      bpm: project.bpm + 1
    };
    expect(fingerprintProject(edited)).not.toBe(preview.baseFingerprint);
  });

  it('does not treat mixer-only tweaks as a different musical fingerprint', () => {
    const project = fixtureProject();
    const quieter = {
      ...project,
      tracks: project.tracks.map((track) => ({ ...track, volume: track.volume - 3, pan: 0.2 }))
    };
    expect(fingerprintProject(quieter)).toBe(fingerprintProject(project));
  });

  it('injects ONLY_CHANGE_TRACK when the prompt says this', () => {
    const proposal: MusicalEditProposal = {
      explanation: 'Less busy',
      intent: 'sparser',
      scope: {},
      constraints: [],
      changes: [{ kind: 'changeDensity', density: 'sparser', trackId: 'tr-piano' }]
    };
    const merged = mergeUiSelectionIntoProposal('Make this less busy', proposal, {
      selectedTrackId: 'tr-piano'
    });
    expect(merged.scope.trackIds).toEqual(['tr-piano']);
    expect(merged.constraints.some((constraint) => constraint.type === 'ONLY_CHANGE_TRACK' && constraint.trackId === 'tr-piano')).toBe(true);
  });

  it('does not let piano selection override an explicit chorus request', () => {
    const proposal: MusicalEditProposal = {
      explanation: 'Punchier chorus',
      intent: 'punchier',
      scope: { sectionTypes: ['chorus'] },
      constraints: [],
      changes: [{ kind: 'changeVelocity', velocityDelta: 8, trackId: 'tr-drums' }]
    };
    const merged = mergeUiSelectionIntoProposal('Make the chorus punchier', proposal, {
      selectedTrackId: 'tr-piano'
    });
    expect(merged.scope.sectionTypes).toEqual(['chorus']);
    expect(merged.scope.trackIds).toBeUndefined();
  });

  it('injects loop bars when the prompt says this', () => {
    const proposal: MusicalEditProposal = {
      explanation: 'More energy',
      intent: 'energy',
      scope: {},
      constraints: [],
      changes: [{ kind: 'changeVelocity', velocityDelta: 6, trackId: 'tr-drums' }]
    };
    const merged = mergeUiSelectionIntoProposal('Make this more energetic', proposal, {
      playbackLoop: { startBar: 17, endBar: 26 }
    });
    expect(merged.scope.barRange).toEqual({ startBar: 17, endBar: 26 });
    expect(merged.constraints.some((constraint) => constraint.type === 'ONLY_CHANGE_BARS')).toBe(true);
  });

  it('never reports changing tracks with zero clips when notes actually changed', () => {
    const project = fixtureProject();
    const preview = previewMusicalEdit(project, punchierChorusProposal());
    expect(preview.affected.trackIds.length).toBeGreaterThan(0);
    expect(preview.affected.clipIds.length).toBeGreaterThan(0);
    expect(preview.affected.clipIdsModified.length).toBeGreaterThan(0);
  });

  it('rejects unknown kinds as invalid without mutating source', () => {
    const project = fixtureProject();
    const parsed = parseMusicalEditProposal({
      explanation: 'Nope',
      intent: 'bad',
      scope: {},
      constraints: [],
      changes: [{ kind: 'setTempo', tempo: 120 }]
    });
    const preview = previewMusicalEdit(project, {
      ...parsed,
      changes: [{ kind: 'notARealKind' as MusicalEditProposal['changes'][number]['kind'] }]
    });
    expect(preview.status).toBe('invalid');
    expect(fingerprintProject(project)).toBe(fingerprintProject(fixtureProject()));
  });

  it('sends section occupancy and clip stats to the planner context', () => {
    const context = buildEditContext(fixtureProject());
    const formatted = formatEditContextForPlanner(context);
    expect(formatted).toContain('OCCUPANCY BY SECTION:');
    expect(formatted).toContain('SECTION CLIP STATS');
    expect(formatted).toMatch(/chorus/);
    expect(formatted).toMatch(/tr-drums/);
    expect(formatted).toMatch(/vel≈/);
  });

  it('refuses changeVelocity without an explicit velocityDelta', () => {
    const project = fixtureProject();
    expect(() => compileProposal({
      explanation: 'Louder',
      intent: 'louder',
      scope: { trackIds: ['tr-drums'] },
      constraints: [],
      changes: [{ kind: 'changeVelocity', trackId: 'tr-drums', barRange: { startBar: 13, endBar: 17 } }]
    }, project)).toThrow(CompileProposalError);
  });

  it('transposing a patternRef clip updates resolved notes, fingerprint, and detaches the bank', () => {
    const project = fixtureProject();
    const drums = project.tracks.find((track) => track.id === 'tr-drums')!;
    const clip = getTrackClips(drums)[0]!;
    const bankNotes = clip.notes.map((entry) => ({ ...entry }));
    const linked = {
      ...project,
      patterns: [{
        id: 'pat-drums',
        name: 'Kit',
        trackType: 'drums' as const,
        lengthBars: 4,
        notes: bankNotes
      }],
      tracks: project.tracks.map((track) => {
        if (track.id !== 'tr-drums') {
          return track;
        }
        const nextClip = { ...clip, notes: [] as MidiNoteEvent[], patternRef: 'pat-drums' };
        return {
          ...track,
          clips: [nextClip],
          midiData: { ...(track.midiData ?? {}), clips: [nextClip] }
        };
      })
    };
    const beforeHash = fingerprintProject(linked);
    const after = applyMutations(linked, [{
      type: 'transpose',
      trackId: 'tr-drums',
      barRange: { startBar: 13, endBar: 17 },
      semitones: -24
    }]);
    const afterClip = getTrackClips(after.tracks.find((track) => track.id === 'tr-drums')!)[0]!;
    expect(afterClip.patternRef).toBeUndefined();
    expect(resolveClipNotes(afterClip, after)[0]!.pitch).toBe(bankNotes[0]!.pitch - 24);
    expect(fingerprintProject(after)).not.toBe(beforeHash);
  });
});

describe('proposal density recap', () => {
  it('labels sparser vs busier instead of a generic rhythmic-movement line', () => {
    expect(describeExecutedMutation({
      type: 'changeDensity',
      trackId: 'tr-arp',
      mode: 'sparser'
    })).toBe('Thinner texture');
    expect(describeExecutedMutation({
      type: 'changeDensity',
      trackId: 'tr-arp',
      mode: 'busier'
    })).toBe('Busier texture');
  });

  it('labels generatePattern reuse as a rewritten figure', () => {
    expect(describeExecutedMutation({
      type: 'generatePattern',
      trackId: 'tr-arp',
      barRange: { startBar: 1, endBar: 5 },
      patternType: 'arpeggiated',
      subdivision: '8th',
      octave: 4,
      role: 'accompaniment'
    })).toBe('Rewritten figure');
    expect(describeExecutedMutation({
      type: 'generatePattern',
      trackId: 'tr-new',
      createTrack: {
        name: 'Piano',
        trackType: 'piano',
        role: 'harmony'
      },
      barRange: { startBar: 1, endBar: 5 },
      patternType: 'arpeggiated',
      subdivision: '8th',
      octave: 4,
      role: 'accompaniment'
    })).toBe('Added musical layer');
  });
});

describe('fix leftover MIDI rewrite', () => {
  function denseArpNotes(): MidiNoteEvent[] {
    return Array.from({ length: 8 }, (_, index) => note(`a${index}`, 60 + (index % 4), index * 240, 200, 90));
  }

  function introMessProject(): MusicProject {
    const project = fixtureProject();
    return {
      ...project,
      tracks: [
        namedTrack('tr-lead-a', 'Ambient Synth Lead', 'synth_lead', [
          { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 4, notes: [note('la1', 76, 0, 960)] }
        ]),
        namedTrack('tr-lead-b', 'Ambient Synth Lead', 'synth_lead', [
          { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 4, notes: [note('lb1', 79, 0, 960)] }
        ]),
        namedTrack('tr-arp', 'Ambient Arp Syncopated', 'synth', [
          { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 4, notes: denseArpNotes() }
        ])
      ]
    };
  }

  it('rewrites leftover intro arp MIDI when the proposal only removes a duplicate track', () => {
    const project = introMessProject();
    const originalArp = getTrackClips(project.tracks.find((track) => track.id === 'tr-arp')!)[0]!.notes;
    const everyOther = originalArp.filter((_, index) => index % 2 === 0);
    const preview = previewMusicalEdit(project, {
      explanation: 'Remove a duplicate lead.',
      intent: 'fix intro',
      scope: { sectionTypes: ['intro'] },
      constraints: [],
      changes: [{ kind: 'removeTrack', trackId: 'tr-lead-b' }]
    }, 'fix the intro');
    expect(preview.status).toBe('preview');
    expect(preview.mutations.some((mutation) => mutation.type === 'generatePattern' && mutation.trackId === 'tr-arp')).toBe(true);
    expect(preview.affected.clipIdsModified).toContain('clip-tr-arp-sec-intro');
    const afterArp = getTrackClips(preview.proposedProject.tracks.find((track) => track.id === 'tr-arp')!)[0]!.notes;
    const afterKey = afterArp.map((entry) => `${entry.pitch}:${entry.startTick}`).join('|');
    const originalKey = originalArp.map((entry) => `${entry.pitch}:${entry.startTick}`).join('|');
    const everyOtherKey = everyOther.map((entry) => `${entry.pitch}:${entry.startTick}`).join('|');
    expect(afterKey).not.toBe(originalKey);
    expect(afterKey).not.toBe(everyOtherKey);
    expect(preview.proposedProject.tracks.some((track) => track.id === 'tr-lead-b')).toBe(false);
  });

  it('upgrades changeDensity sparser on a fix prompt to a pattern rewrite', () => {
    const project = introMessProject();
    const originalArp = getTrackClips(project.tracks.find((track) => track.id === 'tr-arp')!)[0]!.notes;
    const preview = previewMusicalEdit(project, {
      explanation: 'Thin the arp.',
      intent: 'fix intro',
      scope: { sectionTypes: ['intro'] },
      constraints: [],
      changes: [{
        kind: 'changeDensity',
        density: 'sparser',
        trackId: 'tr-arp',
        barRange: { startBar: 1, endBar: 5 }
      }]
    }, 'fix this intro');
    expect(preview.mutations.some((mutation) => mutation.type === 'changeDensity')).toBe(false);
    expect(preview.mutations.some((mutation) => mutation.type === 'generatePattern' && mutation.trackId === 'tr-arp')).toBe(true);
    const afterArp = getTrackClips(preview.proposedProject.tracks.find((track) => track.id === 'tr-arp')!)[0]!.notes;
    expect(afterArp.map((entry) => `${entry.pitch}:${entry.startTick}`).join('|'))
      .not.toBe(originalArp.filter((_, index) => index % 2 === 0).map((entry) => `${entry.pitch}:${entry.startTick}`).join('|'));
  });

  it('does not inject a rewrite for a non-fix humanize request', () => {
    const project = introMessProject();
    const preview = previewMusicalEdit(project, {
      explanation: 'Humanize the arp.',
      intent: 'humanize',
      scope: { trackIds: ['tr-arp'], barRange: { startBar: 1, endBar: 5 } },
      constraints: [],
      changes: [{
        kind: 'humanizeTiming',
        trackId: 'tr-arp',
        timingHumanizeTicks: 48,
        barRange: { startBar: 1, endBar: 5 }
      }]
    }, 'humanize the arp');
    expect(preview.mutations.some((mutation) => mutation.type === 'generatePattern')).toBe(false);
    expect(preview.mutations.some((mutation) => mutation.type === 'modifyNotes')).toBe(true);
  });

  it('reuses an explicit lead trackId for generatePattern instead of failing compile', () => {
    const project = introMessProject();
    const preview = previewMusicalEdit(project, {
      explanation: 'Rewrite the intro lead.',
      intent: 'fix intro',
      scope: { sectionTypes: ['intro'] },
      constraints: [],
      changes: [{
        kind: 'generatePattern',
        targetMode: 'reuse',
        trackId: 'tr-lead-a',
        trackType: 'synth_lead',
        patternType: 'ostinato',
        barRange: { startBar: 1, endBar: 5 }
      }]
    }, 'fix the intro');
    expect(preview.status).toBe('preview');
    expect(preview.compileError).toBeUndefined();
    expect(preview.mutations.some((mutation) => (
      mutation.type === 'generatePattern' && mutation.trackId === 'tr-lead-a'
    ))).toBe(true);
  });

  it('does not turn a leftover arp into stacked block chords or stretch the clip', () => {
    const project = introMessProject();
    const beforeLen = getTrackClips(project.tracks.find((track) => track.id === 'tr-arp')!)[0]!.lengthBars;
    const preview = previewMusicalEdit(project, {
      explanation: 'Rewrite the intro arp.',
      intent: 'fix intro',
      scope: { sectionTypes: ['intro'] },
      constraints: [],
      changes: [{
        kind: 'generatePattern',
        targetMode: 'reuse',
        trackId: 'tr-arp',
        trackType: 'synth',
        patternType: 'block',
        subdivision: 'quarter',
        barRange: { startBar: 1, endBar: 9 }
      }]
    }, 'fix the intro');
    expect(preview.status).toBe('preview');
    const pattern = preview.mutations.find((mutation) => mutation.type === 'generatePattern');
    expect(pattern && 'patternType' in pattern ? pattern.patternType : null).toBe('arpeggiated');
    const afterClip = getTrackClips(preview.proposedProject.tracks.find((track) => track.id === 'tr-arp')!)[0]!;
    expect(afterClip.lengthBars).toBe(beforeLen);
    const byTick = new Map<number, number>();
    for (const note of afterClip.notes) {
      byTick.set(note.startTick, (byTick.get(note.startTick) ?? 0) + 1);
    }
    expect([...byTick.values()].every((count) => count === 1)).toBe(true);
  });
});
