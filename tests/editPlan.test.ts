import { describe, expect, it } from 'vitest';

import { validateActions } from '../src/musicEngine/actionValidator';
import { PROJECT_VERSION, type MusicProject } from '../src/common/types';
import { applyContextualIntent } from '../src/services/aiInterpreter';
import { routeUserCommand } from '../src/services/aiCommandRouter';
import {
  inferAllocationFallback,
  isAmbiguousEditPrompt,
  noteInBarRange,
  readAllowedBarRange,
  resolveTrackAllocation,
} from '../src/services/editPlan';

function emptyProject(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p',
    name: 'P',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 90,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 8,
    arrangement: [{ id: 'sec-intro', type: 'intro', startBar: 1, length: 8 }],
    tracks: [{
      id: 'tr-strings',
      name: 'Strings',
      type: 'strings',
      color: '#c4a35a',
      volume: -4,
      pan: 0,
      muted: false,
      solo: false,
      clips: [],
      midiData: { clips: [] },
    }],
    metadata: { style: 'lofi', mood: 'chill' },
  };
}

describe('edit plan allocation and clarification', () => {
  it('treats add-layer prompts as create and in-place prompts as modify', () => {
    expect(inferAllocationFallback('add another layer of strings in the intro', 'add_instrument')).toBe('create');
    expect(inferAllocationFallback('add strings', 'add_instrument')).toBe('create');
    expect(inferAllocationFallback('add a bass line following the piano', 'add_instrument')).toBe('create');
    expect(inferAllocationFallback('make the strings warmer', 'adjust_track')).toBe('modify');
    expect(inferAllocationFallback('add more energy to the strings', 'add_instrument')).toBe('modify');
    expect(inferAllocationFallback('add notes to the existing strings', 'add_instrument')).toBe('modify');
    expect(inferAllocationFallback('make the bass follow the piano', 'adjust_track')).toBe('modify');
  });

  it('does not let relationship imply modify', () => {
    const createFollow = resolveTrackAllocation({
      type: 'add_instrument',
      parameters: { allocation: 'create', relationship: 'follow', referenceTrack: 'piano' },
    }, 'add a bass line following the piano');
    expect(createFollow).toBe('create');
    const modifyFollow = resolveTrackAllocation({
      type: 'adjust_track',
      parameters: { allocation: 'modify', relationship: 'follow', referenceTrack: 'piano' },
    }, 'make the bass follow the piano');
    expect(modifyFollow).toBe('modify');
  });

  it('flags vague prompts as needing clarification', () => {
    expect(isAmbiguousEditPrompt('do something with this')).toBe(true);
    expect(isAmbiguousEditPrompt('add strings to the intro')).toBe(false);
    const response = applyContextualIntent('do something with this', emptyProject(), {
      actions: [{ type: 'add_instrument', parameters: { trackType: 'strings', referenceTrack: 'rhodes', relationship: 'match' } }],
      explanation: 'Adding strings like the rhodes',
      changes: ['added strings'],
      affectedTracks: ['Rhodes'],
      affectedBars: [1],
      provider: 'gemini',
    });
    expect(response.actions).toHaveLength(0);
    expect(response.explanation).toMatch(/more specific/i);
    expect(validateActions(response.actions, emptyProject(), 'do something with this').actions).toHaveLength(0);
  });

  it('does not invent an edit when the planner returned no actions', () => {
    expect(validateActions([], emptyProject(), 'make the chorus bigger').actions).toHaveLength(0);
  });

  it('keeps a planned section instead of overwriting it from prompt keywords', () => {
    const result = validateActions(
      [{ type: 'modify_section', parameters: { section: 'verse', intensity: 0.8 } }],
      emptyProject(),
      'make the chorus feel bigger'
    );
    expect(result.actions[0]?.parameters.section).toBe('verse');
  });

  it('stamps shared protect and bar range onto every action', () => {
    const project = emptyProject();
    project.arrangement = [
      { id: 'sec-chorus', type: 'chorus', startBar: 9, length: 8 },
    ];
    project.durationBars = 16;
    const result = validateActions(
      [
        { type: 'adjust_track', parameters: { allocation: 'modify', trackType: 'strings', section: 'chorus' } },
        { type: 'modify_section', parameters: { section: 'chorus', intensity: 0.8 } },
      ],
      project,
      "make the second half of the chorus fuller but don't change the melody"
    );
    expect(result.actions).toHaveLength(2);
    for (const action of result.actions) {
      expect(action.parameters.protectRoles).toEqual(['melody']);
      expect(action.parameters.allowedBarRange).toEqual({ startBar: 13, endBar: 17 });
    }
  });

  it('keeps barStart inclusive and barEnd exclusive', () => {
    expect(readAllowedBarRange({ barStart: 9, barEnd: 17 })).toEqual({ startBar: 9, endBar: 17 });
    expect(noteInBarRange(0, 9, { startBar: 9, endBar: 17 })).toBe(true);
    expect(noteInBarRange(7 * 1920, 9, { startBar: 9, endBar: 16 })).toBe(false);
    expect(noteInBarRange(7 * 1920, 9, { startBar: 9, endBar: 17 })).toBe(true);
  });

  it('routes add-energy-to-existing through the LLM instead of local add', () => {
    expect(routeUserCommand('add more energy to the strings', emptyProject()).kind).toBe('delegate_llm');
    expect(routeUserCommand('add strings', emptyProject()).kind).toBe('add_melody_instrument');
  });
});
