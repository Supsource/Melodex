import { describe, expect, it } from 'vitest';

import { getTrackClips } from '../src/common/tracks';
import type { MidiNoteEvent, MusicAction } from '../src/common/types';
import { validateEditScope } from '../src/services/musicalEditContext';
import {
  applyMusicalTransforms,
  parseMusicalTransformSpec,
} from '../src/services/musicalTransforms';
import { generateMidiPatch } from '../src/services/midiGenerator';
import { applyActionsToProject } from '../src/services/projectComposer';
import { copilotEvalProjectA } from './fixtures/copilotEvalProjects';

const CHORUS_RANGE = { startBar: 9, endBar: 17 };

function clipNotes(project: ReturnType<typeof copilotEvalProjectA>, trackId: string, sectionId: string): MidiNoteEvent[] {
  const track = project.tracks.find((entry) => entry.id === trackId);
  return getTrackClips(track!).filter((clip) => clip.sectionId === sectionId).flatMap((clip) => clip.notes);
}

function onsetSignature(notes: MidiNoteEvent[]): string[] {
  return [...notes].map((note) => `${note.pitch}:${note.startTick}`).sort();
}

function fullSignature(notes: MidiNoteEvent[]): string[] {
  return [...notes].map((note) => `${note.pitch}:${note.startTick}:${note.velocity}`).sort();
}

function chorusPianoAction(extra: Record<string, unknown>): MusicAction {
  return {
    type: 'modify_section',
    parameters: {
      allocation: 'modify',
      section: 'chorus',
      allowedTrackIds: ['tr-piano'],
      allowedBarRange: CHORUS_RANGE,
      barStart: 9,
      barEnd: 17,
      ...extra,
    },
    reasoning: 'Structured transform',
  };
}

describe('musical transforms', () => {
  it('A Rhythm: subdivide changes chorus onsets, leaves intro, is deterministic', () => {
    const project = copilotEvalProjectA();
    const introBefore = fullSignature(clipNotes(project, 'tr-piano', 'sec-intro'));
    const chorusBefore = onsetSignature(clipNotes(project, 'tr-piano', 'sec-chorus'));
    const action = chorusPianoAction({
      rhythmicTransform: { mode: 'subdivide', subdivision: '8th', amount: 1, maxAddedNotes: 16 },
    });
    const once = applyActionsToProject(project, [action], { userPrompt: 'subdivide piano chorus', recordHistory: false });
    const twice = applyActionsToProject(project, [action], { userPrompt: 'subdivide piano chorus', recordHistory: false });
    const chorusAfter = onsetSignature(clipNotes(once, 'tr-piano', 'sec-chorus'));
    expect(chorusAfter.length).toBeGreaterThan(chorusBefore.length);
    expect(chorusAfter).not.toEqual(chorusBefore);
    expect(fullSignature(clipNotes(once, 'tr-piano', 'sec-intro'))).toEqual(introBefore);
    expect(fullSignature(clipNotes(once, 'tr-drums', 'sec-chorus'))).toEqual(fullSignature(clipNotes(project, 'tr-drums', 'sec-chorus')));
    expect(onsetSignature(clipNotes(twice, 'tr-piano', 'sec-chorus'))).toEqual(chorusAfter);
  });

  it('B Dynamics: crescendo raises velocities through the range and clamps', () => {
    const project = copilotEvalProjectA();
    const drumsBefore = fullSignature(clipNotes(project, 'tr-drums', 'sec-chorus'));
    const after = applyActionsToProject(
      project,
      [chorusPianoAction({
        dynamicTransform: { arc: 'crescendo', amount: 1 },
      })],
      { userPrompt: 'crescendo piano chorus', recordHistory: false }
    );
    const notes = [...clipNotes(after, 'tr-piano', 'sec-chorus')].sort((a, b) => a.startTick - b.startTick);
    expect(notes[0]?.velocity).toBeGreaterThanOrEqual(1);
    expect(notes[notes.length - 1]?.velocity).toBeGreaterThan(notes[0]!.velocity);
    expect(notes.every((note) => note.velocity >= 1 && note.velocity <= 127)).toBe(true);
    expect(fullSignature(clipNotes(after, 'tr-drums', 'sec-chorus'))).toEqual(drumsBefore);

    const clipped = applyMusicalTransforms(
      [{ id: 'hot', pitch: 60, startTick: 7680, durationTicks: 480, velocity: 120, channel: 0 }],
      {
        notes: [],
        clipStartBar: 9,
        range: CHORUS_RANGE,
        timeSignature: '4/4',
        trackType: 'piano',
        seed: 'clamp',
      },
      { dynamic: { arc: 'crescendo', amount: 1 } }
    );
    expect(clipped[0]?.velocity).toBeLessThanOrEqual(127);
  });

  it('C Drums: hat subdivision adds hats in range and leaves piano', () => {
    const project = copilotEvalProjectA();
    const pianoBefore = fullSignature(clipNotes(project, 'tr-piano', 'sec-chorus'));
    const drumsBefore = onsetSignature(clipNotes(project, 'tr-drums', 'sec-chorus'));
    const after = applyActionsToProject(
      project,
      [{
        type: 'modify_section',
        parameters: {
          allocation: 'modify',
          section: 'chorus',
          trackType: 'drums',
          allowedTrackIds: ['tr-drums'],
          allowedBarRange: CHORUS_RANGE,
          barStart: 9,
          barEnd: 17,
          drumTransform: { hatSubdivision: '8th', maxAddedNotes: 16 },
        },
        reasoning: 'Add hats',
      }],
      { userPrompt: 'add hats on drums', recordHistory: false }
    );
    const drumsAfter = clipNotes(after, 'tr-drums', 'sec-chorus');
    expect(onsetSignature(drumsAfter).length).toBeGreaterThan(drumsBefore.length);
    expect(drumsAfter.some((note) => note.pitch === 42 || note.pitch === 44 || note.pitch === 46)).toBe(true);
    expect(fullSignature(clipNotes(after, 'tr-piano', 'sec-chorus'))).toEqual(pianoBefore);
  });

  it('D Atomicity: protect + transform still fails validation; source JSON unchanged', () => {
    const project = copilotEvalProjectA();
    const snapshot = JSON.stringify(project);
    const transformed = applyMusicalTransforms(
      clipNotes(project, 'tr-piano', 'sec-chorus'),
      {
        notes: clipNotes(project, 'tr-piano', 'sec-chorus'),
        clipStartBar: 9,
        range: CHORUS_RANGE,
        timeSignature: '4/4',
        trackType: 'piano',
        seed: 'tr-piano:sec-chorus',
      },
      parseMusicalTransformSpec({ rhythmicTransform: { mode: 'subdivide', amount: 1 } })
    );
    const after = structuredClone(project);
    const piano = after.tracks.find((track) => track.id === 'tr-piano')!;
    getTrackClips(piano).find((clip) => clip.sectionId === 'sec-chorus')!.notes = transformed;
    const scope = validateEditScope(project, after, {
      allowedTrackIds: ['tr-piano'],
      allowedSectionIds: ['sec-chorus'],
      protectTrackIds: ['tr-piano'],
      protectRoles: [],
      createdTrackIds: [],
      editedTrackIds: ['tr-piano'],
      allowedBarRange: CHORUS_RANGE,
    });
    expect(scope.ok).toBe(false);
    expect(JSON.stringify(project)).toBe(snapshot);

    expect(() =>
      applyActionsToProject(
        project,
        [{
          type: 'add_instrument',
          parameters: {
            allocation: 'create',
            trackType: 'guitar',
            section: 'chorus',
            referenceTrack: 'does-not-exist',
            relationship: 'match',
            rhythmicTransform: { mode: 'subdivide', amount: 1 },
          },
        }],
        { userPrompt: 'add guitar matching missing', recordHistory: false }
      )
    ).toThrow();
    expect(JSON.stringify(project)).toBe(snapshot);
  });

  it('E No inference: empty structs are a no-op; tension is not a parameter; unused drumPattern does not invent notes', () => {
    const notes = clipNotes(copilotEvalProjectA(), 'tr-piano', 'sec-chorus');
    const empty = applyMusicalTransforms(notes, {
      notes,
      clipStartBar: 9,
      range: CHORUS_RANGE,
      timeSignature: '4/4',
      trackType: 'piano',
      seed: 'noop',
    }, parseMusicalTransformSpec({}));
    expect(fullSignature(empty)).toEqual(fullSignature(notes));
    expect(parseMusicalTransformSpec({ tension: 1 })).toEqual({});

    const project = copilotEvalProjectA();
    const drumsBefore = fullSignature(clipNotes(project, 'tr-drums', 'sec-chorus'));
    const afterPattern = applyActionsToProject(
      project,
      [{
        type: 'modify_section',
        parameters: {
          allocation: 'modify',
          section: 'chorus',
          allowedTrackIds: ['tr-drums'],
          allowedBarRange: CHORUS_RANGE,
          drumPattern: { hat: [0, 2, 4, 6] },
        },
        reasoning: 'Unused pattern object',
      }],
      { userPrompt: 'unused drum pattern', recordHistory: false }
    );
    expect(fullSignature(clipNotes(afterPattern, 'tr-drums', 'sec-chorus'))).toEqual(drumsBefore);

    const piano = project.tracks.find((track) => track.id === 'tr-piano')!;
    const densityPatch = generateMidiPatch({
      track: piano,
      section: { id: 'sec-chorus', section: 'chorus', barStart: 9, barLength: 8 },
      existingNotes: clipNotes(project, 'tr-piano', 'sec-chorus'),
      changes: { noteDensity: 0.95, patchBaselineNoteDensity: 0.35 },
    });
    expect(densityPatch.operations.some((op) => op.type === 'change_density')).toBe(true);
  });
});
