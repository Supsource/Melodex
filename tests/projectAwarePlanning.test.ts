import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type MidiNoteEvent, type MusicProject, type Track } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { validateActions } from '../src/musicEngine/actionValidator';
import { applyContextualIntent, buildPromptContext } from '../src/services/aiInterpreter';
import { executeAIPlan } from '../src/services/aiPlan';
import { buildInterpreterProjectContext } from '../src/services/interpreterProjectContext';
import { applyActionsToProject } from '../src/services/projectComposer';

function note(id: string, pitch: number, startTick: number, durationTicks = 480, velocity = 80): MidiNoteEvent {
  return { id, pitch, startTick, durationTicks, velocity, channel: 0 };
}

function clipNoteSignature(track: Track | undefined): string[] {
  return getTrackClips(track!)
    .flatMap((clip) => clip.notes)
    .map((entry) => `${entry.id}:${entry.pitch}:${entry.startTick}:${entry.velocity}`);
}

function sectionNoteSignature(track: Track | undefined, sectionId: string): string[] {
  return getTrackClips(track!)
    .filter((clip) => clip.sectionId === sectionId)
    .flatMap((clip) => clip.notes)
    .map((entry) => `${entry.id}:${entry.pitch}:${entry.startTick}:${entry.velocity}`);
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

function phase2Project(): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'proj-phase2',
    name: 'Phase 2 Fixture',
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
      namedTrack('tr-strings', 'Strings', 'strings', [
        { sectionId: 'sec-intro', section: 'intro', startBar: 1, length: 4, notes: [note('s1', 57, 0, 1440)] },
        {
          sectionId: 'sec-chorus',
          section: 'chorus',
          startBar: 13,
          length: 4,
          notes: [
            note('sc1', 57, 0, 1440, 70),
            note('sc2', 64, 1920, 1440, 72),
            note('sc3', 60, 3840, 1440, 74),
            note('sc4', 67, 5760, 1440, 76),
          ],
        },
      ]),
      namedTrack('tr-drums', 'Drums', 'drums', [
        { sectionId: 'sec-chorus', section: 'chorus', startBar: 13, length: 4, notes: [note('d1', 36, 0, 240, 100)] },
      ]),
    ],
    metadata: {
      style: 'lofi',
      mood: 'chill',
      intensity: 0.4,
      noteDensity: 0.35,
      chordProgression: ['Am', 'F', 'C', 'G'],
    },
  };
}

describe('interpreter project context', () => {
  it('exposes occupancy, ids, and density without note arrays', () => {
    const project = phase2Project();
    const context = buildInterpreterProjectContext(project);
    expect(context.tracks.map((track) => track.id)).toContain('tr-strings');
    expect(context.tracks.find((track) => track.id === 'tr-melody')?.role).toBe('melody');
    expect(context.occupancyBySection['sec-chorus']?.some((entry) => entry.trackId === 'tr-drums')).toBe(true);
    expect(context.layersByType.strings).toEqual([{ id: 'tr-strings', name: 'Strings' }]);
    expect(context.arrangement.find((section) => section.id === 'sec-chorus')).toMatchObject({
      startBar: 13,
      endBar: 17,
    });
    const serialized = JSON.stringify(context);
    expect(serialized).not.toMatch(/"pitch":/);
    expect(buildPromptContext('make the chorus fuller', project)).toContain('prompt_extraction_only');
  });
});

describe('phase 2 fixture MusicAction plans', () => {
  it('A: chorus-only plan leaves intro and verse unchanged', () => {
    const project = phase2Project();
    const introBefore = sectionNoteSignature(project.tracks.find((track) => track.id === 'tr-strings'), 'sec-intro');
    const verseBefore = sectionNoteSignature(project.tracks.find((track) => track.id === 'tr-piano'), 'sec-intro');
    const result = applyActionsToProject(
      project,
      [{
        type: 'modify_section',
        parameters: {
          section: 'chorus',
          trackName: 'Strings',
          intensity: 0.9,
          allowedSectionIds: ['sec-chorus'],
        },
        reasoning: 'Raises chorus string intensity using the existing strings layer.',
      }],
      { userPrompt: 'make the chorus fuller', recordHistory: false }
    );
    expect(sectionNoteSignature(result.tracks.find((track) => track.id === 'tr-strings'), 'sec-intro')).toEqual(introBefore);
    expect(sectionNoteSignature(result.tracks.find((track) => track.id === 'tr-piano'), 'sec-intro')).toEqual(verseBefore);
  });

  it('B: protectRoles melody keeps melody notes equal', () => {
    const project = phase2Project();
    const melodyBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-melody'));
    const result = applyActionsToProject(
      project,
      [{
        type: 'modify_section',
        parameters: {
          section: 'chorus',
          intensity: 0.92,
          protectRoles: ['melody'],
        },
        reasoning: 'Adds chorus lift without touching the melody.',
      }],
      { userPrompt: "make the chorus bigger but don't change the melody", recordHistory: false }
    );
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-melody'))).toEqual(melodyBefore);
  });

  it('C: planned bar range leaves first-half chorus notes unchanged', () => {
    const project = phase2Project();
    const strings = project.tracks.find((track) => track.id === 'tr-strings')!;
    const chorus = getTrackClips(strings).find((clip) => clip.sectionId === 'sec-chorus')!;
    const firstHalfBefore = chorus.notes
      .filter((entry) => entry.startTick < 3840)
      .map((entry) => `${entry.id}:${entry.pitch}:${entry.startTick}:${entry.velocity}`);
    const result = applyActionsToProject(
      project,
      [{
        type: 'modify_section',
        parameters: {
          section: 'chorus',
          trackName: 'Strings',
          intensity: 0.95,
          barStart: 15,
          barEnd: 17,
          allowedBarRange: { startBar: 15, endBar: 17 },
        },
        reasoning: 'Changes only the second half of the chorus strings.',
      }],
      { userPrompt: 'change the second half of the chorus strings', recordHistory: false }
    );
    const afterChorus = getTrackClips(result.tracks.find((track) => track.id === 'tr-strings')!)
      .find((clip) => clip.sectionId === 'sec-chorus')!;
    const firstHalfAfter = afterChorus.notes
      .filter((entry) => entry.startTick < 3840)
      .map((entry) => `${entry.id}:${entry.pitch}:${entry.startTick}:${entry.velocity}`);
    expect(firstHalfAfter).toEqual(firstHalfBefore);
  });

  it('D: adjust bass following piano does not add a bass track', () => {
    const project = phase2Project();
    const pianoBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-piano'));
    const result = applyActionsToProject(
      project,
      [{
        type: 'adjust_track',
        parameters: {
          allocation: 'modify',
          trackId: 'tr-bass',
          trackName: 'Bass',
          section: 'chorus',
          referenceTrack: 'piano',
          relationship: 'follow',
        },
        reasoning: 'Rewrites the existing bass to follow the piano.',
      }],
      { userPrompt: 'make the bass follow the piano', recordHistory: false }
    );
    expect(result.tracks.filter((track) => track.type === 'bass')).toHaveLength(1);
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-piano'))).toEqual(pianoBefore);
  });

  it('E: create strings following piano adds a new strings layer', () => {
    const project = phase2Project();
    const pianoBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-piano'));
    const stringsBefore = clipNoteSignature(project.tracks.find((track) => track.id === 'tr-strings'));
    const result = applyActionsToProject(
      project,
      [{
        type: 'add_instrument',
        parameters: {
          allocation: 'create',
          trackType: 'strings',
          trackName: 'Strings',
          section: 'chorus',
          referenceTrack: 'piano',
          relationship: 'follow',
        },
        reasoning: 'Adds harmonic support to make the chorus feel fuller.',
      }],
      { userPrompt: 'add strings following the piano in the chorus', recordHistory: false }
    );
    const added = result.tracks.filter((track) => !project.tracks.some((existing) => existing.id === track.id));
    expect(added).toHaveLength(1);
    expect(added[0]?.type).toBe('strings');
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-piano'))).toEqual(pianoBefore);
    expect(clipNoteSignature(result.tracks.find((track) => track.id === 'tr-strings'))).toEqual(stringsBefore);
  });

  it('F: Phase 1 clarification still returns no action', () => {
    const project = phase2Project();
    const response = applyContextualIntent('do something with this', project, {
      actions: [{ type: 'add_instrument', parameters: { trackType: 'strings' } }],
      explanation: 'Adding strings',
      changes: ['added strings'],
      affectedTracks: ['Strings'],
      affectedBars: [13],
      provider: 'gemini',
    });
    expect(response.actions).toHaveLength(0);
    expect(validateActions([], project, 'do something with this').actions).toHaveLength(0);
  });

  it('G: editing a protected melody in a multi-action plan rolls back', () => {
    const project = phase2Project();
    const snapshot = JSON.stringify(project);
    expect(() =>
      applyActionsToProject(
        project,
        [
          {
            type: 'modify_section',
            parameters: {
              section: 'chorus',
              trackName: 'Strings',
              intensity: 0.8,
              protectRoles: ['melody'],
            },
          },
          {
            type: 'adjust_track',
            parameters: {
              allocation: 'modify',
              trackId: 'tr-melody',
              trackName: 'Melody',
              section: 'chorus',
              referenceTrack: 'piano',
              relationship: 'follow',
              allowedTrackIds: ['tr-melody'],
            },
          },
        ],
        { userPrompt: 'make the chorus bigger and rewrite the melody', recordHistory: false }
      )
    ).toThrow(/Edit scope validation failed|Protected track/);
    expect(JSON.stringify(project)).toBe(snapshot);
  });

  it('H: two successful actions commit the composer candidate', () => {
    const project = phase2Project();
    const actions = [
      {
        type: 'add_instrument' as const,
        parameters: {
          allocation: 'create',
          trackType: 'guitar',
          trackName: 'Guitar',
          section: 'chorus',
          referenceTrack: 'piano',
          relationship: 'follow',
        },
        reasoning: 'Adds a guitar layer that follows the piano in the chorus.',
      },
      {
        type: 'modify_section' as const,
        parameters: {
          section: 'chorus',
          trackName: 'Drums',
          intensity: 0.85,
          protectRoles: ['melody'],
        },
        reasoning: 'Lifts the existing chorus drums slightly.',
      },
    ];
    const composed = applyActionsToProject(project, actions, {
      userPrompt: 'add guitar following the piano and lift the chorus drums',
      recordHistory: false,
    });
    const executed = executeAIPlan(project, actions, {
      userPrompt: 'add guitar following the piano and lift the chorus drums',
      recordHistory: false,
    });
    expect(executed.project.tracks.map((track) => track.name).sort()).toEqual(
      composed.tracks.map((track) => track.name).sort()
    );
    expect(composed.tracks.filter((track) => !project.tracks.some((existing) => existing.id === track.id))).toHaveLength(1);
  });
});
