import { afterEach, describe, expect, it } from 'vitest';

import { getTrackClips } from '../src/common/tracks';
import type { MidiNoteEvent, MusicAction, MusicProject } from '../src/common/types';
import { applyClarificationResponse, isAmbiguousEditPrompt } from '../src/services/editPlan';
import { routeUserCommand } from '../src/services/aiCommandRouter';
import { applyActionsToProject } from '../src/services/projectComposer';
import { buildInterpreterProjectContext } from '../src/services/interpreterProjectContext';
import {
  buildFollowUpContext,
  composeInterpreterUserPrompt,
} from '../src/services/chatSession';
import {
  compactEditScopeFromActions,
  finalizeAppliedMessage,
} from '../src/services/conversationalEdit';
import { projectHistory, snapshotCommand } from '../src/services/projectHistory';
import { copilotEvalProjectA } from './fixtures/copilotEvalProjects';

const RANGE = { startBar: 9, endBar: 17 };

function noteSignature(project: MusicProject, trackId: string): string[] {
  const track = project.tracks.find((entry) => entry.id === trackId);
  return getTrackClips(track!).flatMap((clip) => (
    clip.notes.map((note: MidiNoteEvent) => `${clip.sectionId}:${note.pitch}:${note.startTick}:${note.velocity}`)
  ));
}

function apply(project: MusicProject, actions: MusicAction[], prompt: string): MusicProject {
  return applyActionsToProject(project, actions, { userPrompt: prompt, recordHistory: false });
}

const drumsBusier: MusicAction = {
  type: 'modify_section',
  parameters: {
    allocation: 'modify',
    section: 'chorus',
    trackType: 'drums',
    allowedTrackIds: ['tr-drums'],
    allowedBarRange: RANGE,
    barStart: 9,
    barEnd: 17,
    protectRoles: ['melody'],
    drumTransform: { hatSubdivision: '8th', maxAddedNotes: 8 },
  },
  reasoning: 'Add hats',
};

const pianoTension: MusicAction = {
  type: 'modify_section',
  parameters: {
    allocation: 'modify',
    section: 'chorus',
    allowedTrackIds: ['tr-piano'],
    allowedBarRange: RANGE,
    barStart: 9,
    barEnd: 17,
    protectRoles: ['melody'],
    rhythmicTransform: { mode: 'subdivide', subdivision: '8th', amount: 1, maxAddedNotes: 8 },
  },
  reasoning: 'Subdivide piano',
};

describe('conversational editing', () => {
  afterEach(() => {
    projectHistory.reset();
  });

  it('ignores unapplied pending proposals when building follow-up context', () => {
    const messages = [
      { id: 'u0', role: 'user' as const, content: 'Add more FX.', createdAt: '2020-01-01T00:00:00.000Z' },
      {
        id: 'a0',
        role: 'assistant' as const,
        content: 'Proposed FX swell.',
        createdAt: '2020-01-01T00:00:00.000Z',
        affectedTracks: ['Fx'],
        pendingApply: true,
        editScope: compactEditScopeFromActions([drumsBusier], copilotEvalProjectA()),
      },
      { id: 'u1', role: 'user' as const, content: 'Make the second half build more tension.', createdAt: '2020-01-01T00:00:00.000Z' },
    ];
    const followUp = buildFollowUpContext(messages, 'Make the second half build more tension.');
    expect(followUp.lastAffectedTracks).toEqual([]);
    expect(followUp.lastAppliedDelta ?? []).toEqual([]);
    expect(followUp.lastAssistantProposal).toBe('');
  });

  it('A: second follow-up context is built from the committed project', () => {
    const original = copilotEvalProjectA();
    const after = apply(original, [drumsBusier], 'busier drums');
    const beforeCount = buildInterpreterProjectContext(original).tracks.find((track) => track.id === 'tr-drums')?.noteCount;
    const afterCount = buildInterpreterProjectContext(after).tracks.find((track) => track.id === 'tr-drums')?.noteCount;
    expect(afterCount).toBeGreaterThan(beforeCount ?? 0);

    const messages = [
      { id: 'u1', role: 'user' as const, content: 'Make the drums busier.', createdAt: '2020-01-01T00:00:00.000Z' },
      {
        id: 'a1',
        role: 'assistant' as const,
        content: 'Applied hats in the chorus.',
        createdAt: '2020-01-01T00:00:00.000Z',
        affectedTracks: ['Drums'],
        projectDiffSummary: ['Drums rhythm changed in the chorus.'],
        editScope: compactEditScopeFromActions([drumsBusier], after),
      },
      { id: 'u2', role: 'user' as const, content: 'Now make the piano busier.', createdAt: '2020-01-01T00:00:00.000Z' },
    ];
    const followUp = buildFollowUpContext(messages, 'Now make the piano busier.');
    const composed = composeInterpreterUserPrompt('Now make the piano busier.', followUp);
    expect(composed).toContain('lastAppliedDelta:');
    expect(composed).toContain('Drums rhythm changed');
    expect(composed).toContain('Current user request:\nNow make the piano busier.');
  });

  it('B: piano follow-up does not revert the drum edit', () => {
    const original = copilotEvalProjectA();
    const afterDrums = apply(original, [drumsBusier], 'drums');
    const drumsAfterFirst = noteSignature(afterDrums, 'tr-drums');
    expect(drumsAfterFirst).not.toEqual(noteSignature(original, 'tr-drums'));
    const afterPiano = apply(afterDrums, [pianoTension], 'piano');
    expect(noteSignature(afterPiano, 'tr-drums')).toEqual(drumsAfterFirst);
    expect(noteSignature(afterPiano, 'tr-piano')).not.toEqual(noteSignature(original, 'tr-piano'));
  });

  it('C: too-busy follow-up stays a bounded drum edit, not a new song', () => {
    const original = copilotEvalProjectA();
    const busier = apply(original, [drumsBusier], 'busier');
    const quieter: MusicAction = {
      type: 'modify_section',
      parameters: {
        allocation: 'modify',
        section: 'chorus',
        trackType: 'drums',
        allowedTrackIds: ['tr-drums'],
        allowedBarRange: RANGE,
        barStart: 9,
        barEnd: 17,
        dynamicTransform: { arc: 'diminuendo', amount: 0.4 },
      },
      reasoning: 'Ease drum intensity',
    };
    expect(quieter.type).not.toBe('create_song');
    const after = apply(busier, [quieter], 'too busy');
    expect(after.tracks.some((track) => track.id === 'tr-drums')).toBe(true);
    expect(after.tracks).toHaveLength(original.tracks.length);
    expect(noteSignature(after, 'tr-melody')).toEqual(noteSignature(busier, 'tr-melody'));
    expect(noteSignature(after, 'tr-piano')).toEqual(noteSignature(busier, 'tr-piano'));
  });

  it('D: protected melody stays equal across two edits', () => {
    const original = copilotEvalProjectA();
    const once = apply(original, [drumsBusier], 'drums');
    const twice = apply(once, [pianoTension], 'piano');
    expect(noteSignature(twice, 'tr-melody')).toEqual(noteSignature(original, 'tr-melody'));
  });

  it('E: undo restores the exact previous committed project', () => {
    const original = copilotEvalProjectA();
    const first = apply(original, [drumsBusier], 'drums');
    const second = apply(first, [pianoTension], 'piano');
    projectHistory.execute(snapshotCommand('AI: drums', original, first), original);
    projectHistory.execute(snapshotCommand('AI: piano', first, second), first);
    const undone = projectHistory.undo(second);
    expect(JSON.stringify(undone)).toBe(JSON.stringify(first));
  });

  it('F: failed second edit leaves the first commit untouched', () => {
    const original = copilotEvalProjectA();
    const first = apply(original, [drumsBusier], 'drums');
    const snapshot = JSON.stringify(first);
    expect(() =>
      apply(first, [{
        type: 'add_instrument',
        parameters: {
          allocation: 'create',
          trackType: 'guitar',
          section: 'chorus',
          referenceTrack: 'does-not-exist',
          relationship: 'match',
        },
      }], 'bad follow-up')
    ).toThrow();
    expect(JSON.stringify(first)).toBe(snapshot);
  });

  it('G: ambiguous follow-ups clarify instead of mutating', () => {
    expect(isAmbiguousEditPrompt('change the middle')).toBe(true);
    expect(isAmbiguousEditPrompt('do something with this')).toBe(true);
    const clarified = applyClarificationResponse({
      actions: [drumsBusier],
      explanation: 'Changing things',
      changes: ['all'],
      affectedTracks: ['Drums'],
      affectedBars: [9],
      provider: 'gemini',
    });
    expect(clarified.actions).toHaveLength(0);
    expect(clarified.explanation).toMatch(/more specific/i);
  });

  it('H: applied copy uses the real delta, not a fake piano claim', () => {
    const original = copilotEvalProjectA();
    const after = apply(original, [drumsBusier], 'drums');
    const result = finalizeAppliedMessage({
      llmExplanation: 'Added rhythmic movement to the piano.',
      claimedTracks: ['Piano'],
      before: original,
      after,
    });
    expect(result.content).not.toMatch(/Added rhythmic movement to the piano/);
    expect(result.projectDiffSummary.join(' ')).not.toMatch(/Piano/i);
    expect(result.content).toMatch(/Applied:/);
    expect(result.content).toMatch(/did not change Piano/i);
  });

  it('routes undo that to the history command, not the LLM', () => {
    expect(routeUserCommand('undo that', copilotEvalProjectA()).kind).toBe('undo_last');
    expect(routeUserCommand('redo that', copilotEvalProjectA()).kind).toBe('redo_last');
    expect(routeUserCommand('undo the drums', copilotEvalProjectA()).kind).not.toBe('undo_last');
  });
});
