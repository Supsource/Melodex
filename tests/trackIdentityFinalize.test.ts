import { describe, expect, it } from 'vitest';

import { validateActions } from '../src/musicEngine/actionValidator';
import type { MusicAction } from '../src/common/types';
import { executeAIPlan } from '../src/services/aiPlan';
import { getTrackClips } from '../src/common/tracks';
import { validateEditScope } from '../src/services/musicalEditContext';
import { routeUserCommand } from '../src/services/aiCommandRouter';
import {
  finalizeActionScope,
  noteInBarRange,
  parseAffectedRangeFromPrompt,
  readStringList,
  resolveCurrentProjectTrack,
  stampPlanScope,
} from '../src/services/editPlan';
import { copilotEvalRealisticProject } from './fixtures/copilotEvalProjects';

const SECOND_HALF = { startBar: 9, endBar: 17 };

function names(project = copilotEvalRealisticProject()) {
  return project.tracks.map((track) => ({ id: track.id, name: track.name }));
}

describe('track identity finalize (realistic names)', () => {
  it('A: drums alias stamps tr-drums, not name Drums', () => {
    const project = copilotEvalRealisticProject();
    const resolved = resolveCurrentProjectTrack(project, 'drums');
    expect(resolved.status).toBe('resolved');
    if (resolved.status !== 'resolved') {
      return;
    }
    expect(resolved.track.id).toBe('tr-drums');
    expect(resolved.track.name).toBe('Drum Lofi');

    const stamped = finalizeActionScope({
      type: 'adjust_track',
      parameters: { allocation: 'modify', trackName: 'Drums', intensity: 0.7 },
    }, project, 'make the drums more present');
    expect(stamped.parameters.trackId).toBe('tr-drums');
    expect(stamped.parameters.trackName).toBe('Drums');
    expect(names(project)).toEqual(names());

    const executed = executeAIPlan(project, [stamped], {
      userPrompt: 'make the drums more present',
      recordHistory: false,
    });
    expect(executed.project.tracks.find((track) => track.id === 'tr-drums')?.name).toBe('Drum Lofi');
  });

  it('B: piano alias stamps tr-piano even though the visible name is Rhodes', () => {
    const project = copilotEvalRealisticProject();
    const stamped = finalizeActionScope({
      type: 'adjust_track',
      parameters: { allocation: 'modify', trackName: 'piano', intensity: 0.6 },
    }, project, 'make the piano carry more tension');
    expect(stamped.parameters.trackId).toBe('tr-piano');
    expect(project.tracks.find((track) => track.id === 'tr-piano')?.name).toBe('Rhodes');
  });

  it('C: FX alias stamps tr-fx even though the visible name is Fx', () => {
    const project = copilotEvalRealisticProject();
    const stamped = finalizeActionScope({
      type: 'adjust_track',
      parameters: { allocation: 'modify', trackName: 'FX', intensity: 0.5 },
    }, project, 'make the FX quieter');
    expect(stamped.parameters.trackId).toBe('tr-fx');
    expect(project.tracks.find((track) => track.id === 'tr-fx')?.name).toBe('Fx');
  });

  it('D: keep drums / piano tension stamps allowed piano and protect drums, then executes', () => {
    const project = copilotEvalRealisticProject();
    const prompt = 'Too much. Keep the drums, but make the piano carry more of the tension.';
    const result = validateActions([
      {
        type: 'modify_section',
        parameters: {
          allocation: 'modify',
          trackName: 'piano',
          allowedTrackIds: ['piano'],
          protectTrackIds: ['drums'],
          section: 'chorus',
          allowedBarRange: SECOND_HALF,
          rhythmicTransform: { mode: 'subdivide', subdivision: '8th', amount: 1, maxAddedNotes: 8 },
        },
      },
    ], project, prompt);
    expect(result.actions).toHaveLength(1);
    const allowed = readStringList(result.actions[0]!.parameters as Record<string, unknown>, 'allowedTrackIds');
    const protect = readStringList(result.actions[0]!.parameters as Record<string, unknown>, 'protectTrackIds');
    expect(allowed).toEqual(['tr-piano']);
    expect(protect).toContain('tr-drums');
    const executed = executeAIPlan(project, result.actions, { userPrompt: prompt, recordHistory: false });
    expect(executed.project.tracks.find((track) => track.id === 'tr-piano')?.name).toBe('Rhodes');
    expect(executed.project.tracks.find((track) => track.id === 'tr-drums')?.name).toBe('Drum Lofi');
  });

  it('D2: extra named layers are dropped when the user uniquely names piano as the change target', () => {
    const project = copilotEvalRealisticProject();
    const prompt = 'Too much. Keep the drums, but make the piano carry more of the tension.';
    const result = validateActions([
      {
        type: 'adjust_track',
        parameters: {
          allocation: 'modify',
          trackId: 'tr-piano',
          allowedTrackIds: ['tr-piano'],
          protectTrackIds: ['tr-drums'],
          intensity: 0.6,
        },
      },
      {
        type: 'adjust_track',
        parameters: {
          allocation: 'modify',
          trackId: 'tr-strings',
          allowedTrackIds: ['tr-strings'],
          protectTrackIds: ['tr-drums'],
          intensity: 0.4,
        },
      },
    ], project, prompt);
    expect(result.actions).toHaveLength(1);
    expect(result.actions[0]!.parameters.trackId).toBe('tr-piano');
    expect(readStringList(result.actions[0]!.parameters as Record<string, unknown>, 'allowedTrackIds')).toEqual(['tr-piano']);
    expect(readStringList(result.actions[0]!.parameters as Record<string, unknown>, 'protectTrackIds')).toContain('tr-drums');
  });

  it('E: stampPlanScope adds a bounded second-half range without inventing actions', () => {
    const project = copilotEvalRealisticProject();
    const prompt = 'Make the second half build more tension.';
    expect(parseAffectedRangeFromPrompt(prompt, project)).toEqual(SECOND_HALF);
    const stamped = stampPlanScope([
      {
        type: 'modify_section',
        parameters: {
          allocation: 'modify',
          trackType: 'drums',
          intensity: 0.7,
        },
      },
    ], project, prompt);
    expect(stamped).toHaveLength(1);
    expect(stamped[0]!.parameters.allowedBarRange).toEqual(SECOND_HALF);
    expect(stamped[0]!.parameters.trackId).toBe('tr-drums');
  });

  it('F: two bass tracks clarify instead of first-match', () => {
    const project = copilotEvalRealisticProject();
    expect(resolveCurrentProjectTrack(project, 'bass').status).toBe('ambiguous');
    const result = validateActions([
      {
        type: 'adjust_track',
        parameters: { allocation: 'modify', trackType: 'bass', intensity: 0.8 },
      },
    ], project, 'Make the bass more present.');
    expect(result.actions).toHaveLength(0);
  });

  it('does not silently resolve allowed vs protect conflicts', () => {
    const project = copilotEvalRealisticProject();
    const actions: MusicAction[] = [{
      type: 'modify_section',
      parameters: {
        allocation: 'modify',
        trackId: 'tr-piano',
        allowedTrackIds: ['tr-piano'],
        protectTrackIds: ['tr-piano'],
        section: 'chorus',
        allowedBarRange: SECOND_HALF,
        rhythmicTransform: { mode: 'subdivide', subdivision: '8th', amount: 1, maxAddedNotes: 8 },
      },
    }];
    const stamped = validateActions(actions, project, 'make the piano busier');
    expect(readStringList(stamped.actions[0]!.parameters as Record<string, unknown>, 'allowedTrackIds')).toContain('tr-piano');
    expect(readStringList(stamped.actions[0]!.parameters as Record<string, unknown>, 'protectTrackIds')).toContain('tr-piano');

    const after = structuredClone(project);
    const piano = after.tracks.find((track) => track.id === 'tr-piano')!;
    const chorus = getTrackClips(piano).find((clip) => clip.sectionId === 'sec-chorus')!;
    chorus.notes = [...chorus.notes, { ...chorus.notes[0]!, id: 'extra-conflict', pitch: 72, startTick: 240 }];
    const scope = validateEditScope(project, after, {
      allowedTrackIds: ['tr-piano'],
      allowedSectionIds: ['sec-chorus'],
      protectTrackIds: ['tr-piano'],
      protectRoles: [],
      createdTrackIds: [],
      editedTrackIds: ['tr-piano'],
      allowedBarRange: SECOND_HALF,
    });
    expect(scope.ok).toBe(false);
  });

  it('G: second finalize sees the updated project and current ids', () => {
    const project = copilotEvalRealisticProject();
    const first = validateActions([{
      type: 'adjust_track',
      parameters: { allocation: 'modify', trackName: 'drums', intensity: 0.8 },
    }], project, 'make the drums more');
    const after = executeAIPlan(project, first.actions, { userPrompt: 'make the drums more', recordHistory: false }).project;
    const second = finalizeActionScope({
      type: 'adjust_track',
      parameters: { allocation: 'modify', trackName: 'piano', intensity: 0.7 },
    }, after, 'make the piano more');
    expect(second.parameters.trackId).toBe('tr-piano');
    expect(after.tracks.map((track) => track.id).sort()).toEqual([...project.tracks.map((track) => track.id)].sort());
  });

  it('second-half drum tension does not change Drum Lofi notes before the range', () => {
    const project = copilotEvalRealisticProject();
    const drums = project.tracks.find((track) => track.id === 'tr-drums')!;
    const outsideBefore = getTrackClips(drums).flatMap((clip) => (
      clip.notes
        .filter((note) => !noteInBarRange(note.startTick, clip.startBar, SECOND_HALF))
        .map((note) => `${clip.id}:${note.id}:${note.pitch}:${note.startTick}`)
    )).sort();
    const result = executeAIPlan(project, [{
      type: 'modify_section',
      parameters: {
        allocation: 'modify',
        trackId: 'tr-drums',
        allowedTrackIds: ['tr-drums'],
        allowedBarRange: SECOND_HALF,
        barStart: 9,
        barEnd: 17,
        drumTransform: { hatSubdivision: '8th', ghostNotes: 0.4, closingFill: true, maxAddedNotes: 8 },
      },
    }], { userPrompt: 'Make the second half build more tension.', recordHistory: false });
    const afterDrums = result.project.tracks.find((track) => track.id === 'tr-drums')!;
    const outsideAfter = getTrackClips(afterDrums).flatMap((clip) => (
      clip.notes
        .filter((note) => !noteInBarRange(note.startTick, clip.startBar, SECOND_HALF))
        .map((note) => `${clip.id}:${note.id}:${note.pitch}:${note.startTick}`)
    )).sort();
    expect(outsideAfter).toEqual(outsideBefore);
    expect(afterDrums.name).toBe('Drum Lofi');
  });

  it('H: existing-project prompts stay on the contextual LLM route', () => {
    const project = copilotEvalRealisticProject();
    expect(routeUserCommand('Make the second half build more tension.', project).kind).toBe('delegate_llm');
    expect(project.tracks.length).toBeGreaterThan(0);
  });
});
