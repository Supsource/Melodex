import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/lib/ipc', () => ({
  hasElectronBridge: () => false,
  getDesktopApi: () => ({
    controlPlane: {
      beginGeneration: vi.fn(),
      completeGeneration: vi.fn(),
      failGeneration: vi.fn()
    }
  })
}));

import { PROJECT_VERSION, type MusicAction, type MusicProject, type Track } from '../src/common/types';
import {
  emptyCreateSongToolsAreUnhandled,
  isEmptyProjectCreateSongPrompt,
  isExplicitNewSongGenerationPrompt,
  routeUserCommand,
  shouldRunEmptyProjectCopilotTools
} from '../src/services/aiCommandRouter';
import { isExplicitNewSongPrompt } from '../src/musicEngine/actionValidator';
import { createProject, executeAIPlan } from '../src/services/aiPlan';
import { validateAndExpandMusicPlansActions } from '../src/services/musicPlan';
import {
  assertValidCreateSongPlan,
  GENERATION_NO_MUSIC_ERROR,
  GENERATION_NO_PLAN_ERROR,
  hasValidCreateSongPlan,
  projectHasGeneratedMusicalContent,
  shouldRetryEmptyProjectCreateSongPlan
} from '../src/services/generationOutput';
import { cloneProjectSnapshot } from '../src/services/chatSession';
import { getTrackClips } from '../src/common/tracks';
import { projectHistory, snapshotCommand } from '../src/services/projectHistory';
import { shouldBillAiTurn } from '../src/renderer/lib/billableGeneration';
import { executeDawTool, type DawToolContext } from '../src/renderer/services/dawToolExecutor';

const VALID_MUSIC_PLAN = {
  tempo: 85,
  key: 'A Minor',
  genre: 'lofi',
  mood: 'chill' as const,
  structure: [
    { section: 'intro' as const, bars: 4 },
    { section: 'verse' as const, bars: 8 }
  ],
  harmony: {
    progression: ['Am', 'F', 'C', 'G'],
    rhythmPattern: 'laid-back'
  },
  tracks: [
    { type: 'drums' as const },
    { type: 'bass' as const },
    { type: 'chords' as const },
    { type: 'pads' as const }
  ]
};

function emptyProject(overrides: Partial<MusicProject> = {}): MusicProject {
  return {
    version: PROJECT_VERSION,
    id: 'p-empty',
    name: 'Untitled',
    createdAt: '2020-01-01T00:00:00.000Z',
    updatedAt: '2020-01-01T00:00:00.000Z',
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    durationBars: 32,
    tracks: [],
    arrangement: [
      { id: 's1', type: 'intro', startBar: 1, length: 4 },
      { id: 's2', type: 'verse', startBar: 5, length: 8 }
    ],
    metadata: { style: 'lofi', mood: 'chill' },
    ...overrides
  };
}

function midiNote(pitch = 60) {
  return {
    id: `n-${pitch}`,
    pitch,
    startTick: 0,
    durationTicks: 480,
    velocity: 80,
    channel: 0
  };
}

function drumTrack(notes: ReturnType<typeof midiNote>[]): Track {
  const clip = {
    id: 'c1',
    trackId: 't-drums',
    section: 'verse' as const,
    startBar: 1,
    lengthBars: 4,
    pattern: 'kit',
    notes,
    updatedAt: '2020-01-01T00:00:00.000Z'
  };
  return {
    id: 't-drums',
    name: 'Drums',
    type: 'drums',
    color: '#888',
    volume: 0,
    pan: 0,
    muted: false,
    solo: false,
    clips: [clip],
    midiData: { clips: [clip] }
  };
}

const createSongAction: MusicAction = {
  type: 'create_song',
  parameters: {
    musicPlan: VALID_MUSIC_PLAN,
    useAiMusicPlan: true
  }
};

describe('isExplicitNewSongGenerationPrompt', () => {
  it('matches generate/create/compose/produce/make a beat or song', () => {
    for (const prompt of [
      'generate a lo fi beat',
      'Create a lofi beat',
      'compose a song',
      'produce a beat',
      'make a beat',
      'create a new song',
      'new beat',
      'generate cinematic music beat',
      'generate lofi beat',
      'generate a rock melody',
      'generate a guitar lead',
      'generate rock'
    ]) {
      expect(isExplicitNewSongGenerationPrompt(prompt), prompt).toBe(true);
    }
  });

  it('does not match lone project/track/arrangement/start edit phrasing', () => {
    for (const prompt of [
      'make the track louder',
      'start the arrangement',
      'change the project',
      'add a guitar track',
      'set the key to D minor'
    ]) {
      expect(isExplicitNewSongGenerationPrompt(prompt), prompt).toBe(false);
    }
  });
});

describe('empty-project Copilot skip guard', () => {
  it('skips Copilot for generate a lo fi beat on an empty project', () => {
    expect(shouldRunEmptyProjectCopilotTools(0, 'generate a lo fi beat')).toBe(false);
  });

  it('skips Copilot for article-less generate prompts on an empty project', () => {
    expect(shouldRunEmptyProjectCopilotTools(0, 'generate cinematic music beat')).toBe(false);
    expect(shouldRunEmptyProjectCopilotTools(0, 'generate lofi beat')).toBe(false);
  });

  it('skips Copilot for generate a rock melody on an empty project', () => {
    expect(isEmptyProjectCreateSongPrompt('generate a rock melody')).toBe(true);
    expect(shouldRunEmptyProjectCopilotTools(0, 'generate a rock melody')).toBe(false);
    expect(emptyCreateSongToolsAreUnhandled('generate a rock melody', 0, false)).toBe(true);
  });

  it('skips Copilot for isolated instrument generation on an empty project', () => {
    expect(shouldRunEmptyProjectCopilotTools(0, 'Generate an 8-bar dark syncopated bassline in F minor at 95 BPM')).toBe(false);
  });

  it('still uses Copilot for empty-project non-generation prompts', () => {
    expect(shouldRunEmptyProjectCopilotTools(0, 'set the key to D minor')).toBe(true);
    expect(shouldRunEmptyProjectCopilotTools(0, 'add guitar')).toBe(true);
  });

  it('does not use Copilot on a filled project', () => {
    expect(shouldRunEmptyProjectCopilotTools(1, 'generate a lo fi beat')).toBe(false);
    expect(shouldRunEmptyProjectCopilotTools(1, 'add guitar')).toBe(false);
  });
});

describe('filled-project generate prompt routing', () => {
  it('does not treat generate a lo fi beat as an explicit new-song override', () => {
    const filled = emptyProject({ tracks: [drumTrack([midiNote()])] });
    expect(isExplicitNewSongPrompt('generate a lo fi beat')).toBe(false);
    expect(routeUserCommand('generate a lo fi beat', filled).kind).toBe('delegate_llm');
    expect(shouldRunEmptyProjectCopilotTools(filled.tracks.length, 'generate a lo fi beat')).toBe(false);
  });
});

describe('projectHasGeneratedMusicalContent', () => {
  it('is false for empty vs empty tracks with no notes', () => {
    const before = emptyProject();
    const after = emptyProject({
      tracks: [drumTrack([])],
      bpm: 90,
      metadata: { ...emptyProject().metadata, scale: 'minor' }
    });
    expect(projectHasGeneratedMusicalContent(before, after)).toBe(false);
  });

  it('is false for BPM/key-only diffs', () => {
    const before = emptyProject();
    const after = emptyProject({ bpm: 100, key: 'D Minor' });
    expect(projectHasGeneratedMusicalContent(before, after)).toBe(false);
  });

  it('is true when notes are added vs an empty snapshot', () => {
    const before = emptyProject();
    const after = emptyProject({ tracks: [drumTrack([midiNote(36)])] });
    expect(projectHasGeneratedMusicalContent(before, after)).toBe(true);
  });

  it('is false when after still has only the snapshot notes', () => {
    const before = emptyProject({ tracks: [drumTrack([midiNote(36)])] });
    const after = emptyProject({
      tracks: [drumTrack([midiNote(36)])],
      bpm: 110,
      key: 'C Major'
    });
    expect(projectHasGeneratedMusicalContent(before, after)).toBe(false);
  });

  it('counts pattern-backed notes via project.patterns', () => {
    const before = emptyProject();
    const after = emptyProject({
      patterns: [
        {
          id: 'pat-1',
          name: 'Kit',
          trackType: 'drums',
          lengthBars: 4,
          notes: [midiNote(36), midiNote(38)]
        }
      ],
      tracks: [
        {
          ...drumTrack([]),
          clips: [
            {
              id: 'c-pat',
              trackId: 't-drums',
              section: 'verse',
              startBar: 1,
              lengthBars: 4,
              pattern: 'kit',
              notes: [],
              patternRef: 'pat-1',
              updatedAt: '2020-01-01T00:00:00.000Z'
            }
          ],
          midiData: {
            clips: [
              {
                id: 'c-pat',
                trackId: 't-drums',
                section: 'verse',
                startBar: 1,
                lengthBars: 4,
                pattern: 'kit',
                notes: [],
                patternRef: 'pat-1',
                updatedAt: '2020-01-01T00:00:00.000Z'
              }
            ]
          }
        }
      ]
    });
    expect(projectHasGeneratedMusicalContent(before, after)).toBe(true);
  });
});

describe('create_song plan invariant', () => {
  it('throws when actions have no valid create_song plan', () => {
    expect(() => assertValidCreateSongPlan([{ type: 'change_tempo', parameters: { bpm: 90 } }])).toThrow(
      GENERATION_NO_PLAN_ERROR
    );
    expect(() =>
      assertValidCreateSongPlan([{ type: 'create_song', parameters: { bpm: 90 } }])
    ).toThrow(GENERATION_NO_PLAN_ERROR);
  });

  it('accepts a schema-valid musicPlan', () => {
    expect(assertValidCreateSongPlan([createSongAction]).type).toBe('create_song');
  });

  it('treats add_instrument-only empty generate as no song plan', () => {
    const addInstruments: MusicAction[] = [
      { type: 'add_instrument', parameters: { allocation: 'create', trackType: 'drums' } },
      { type: 'add_instrument', parameters: { allocation: 'create', trackType: 'bass' } },
      { type: 'add_instrument', parameters: { allocation: 'create', trackType: 'piano' } },
      { type: 'add_instrument', parameters: { allocation: 'create', trackType: 'pads' } }
    ];
    expect(hasValidCreateSongPlan(addInstruments)).toBe(false);
    expect(() => assertValidCreateSongPlan(addInstruments)).toThrow(GENERATION_NO_PLAN_ERROR);
  });
});

describe('empty-project create_song contract is genre-agnostic', () => {
  const addInstruments: MusicAction[] = [
    { type: 'add_instrument', parameters: { allocation: 'create', trackType: 'drums' } },
    { type: 'add_instrument', parameters: { allocation: 'create', trackType: 'bass' } }
  ];

  it('retries the same way for lofi and rock generate prompts', () => {
    for (const prompt of [
      'generate a chill lofi beat',
      'generate a rock beat',
      'generate a rock melody'
    ]) {
      expect(isEmptyProjectCreateSongPrompt(prompt), prompt).toBe(true);
      expect(shouldRetryEmptyProjectCreateSongPlan(prompt, 0, addInstruments), prompt).toBe(true);
      expect(shouldRetryEmptyProjectCreateSongPlan(prompt, 1, addInstruments), prompt).toBe(false);
    }
  });

  it('does not retry when a valid musicPlan is already present', () => {
    expect(hasValidCreateSongPlan([createSongAction])).toBe(true);
    expect(shouldRetryEmptyProjectCreateSongPlan('generate a rock beat', 0, [createSongAction])).toBe(false);
  });
});

describe('shouldBillAiTurn', () => {
  it('bills empty-project explicit generation and filled-project billable routes', () => {
    expect(shouldBillAiTurn('delegate_llm', 0, 'generate a lo fi beat')).toBe(true);
    expect(shouldBillAiTurn('delegate_llm', 0, 'generate cinematic music beat')).toBe(true);
    expect(shouldBillAiTurn('delegate_llm', 0, 'generate lofi beat')).toBe(true);
    expect(shouldBillAiTurn('delegate_llm', 1, 'add guitar')).toBe(true);
    expect(shouldBillAiTurn('regenerate_bass', 2, 'regenerate the bass')).toBe(true);
  });

  it('does not bill empty-project metadata-only Copilot prompts', () => {
    expect(shouldBillAiTurn('delegate_llm', 0, 'set the key to D minor')).toBe(false);
    expect(shouldBillAiTurn('set_bpm', 0, 'set BPM to 90')).toBe(false);
    expect(shouldBillAiTurn('delegate_llm', 0, 'Generate an 8-bar dark syncopated bassline in F minor at 95 BPM')).toBe(true);
  });
});

describe('empty create-song Copilot tools fail-closed', () => {
  it('does not treat article-less generate prompts as handled when no music was produced', () => {
    for (const prompt of ['generate cinematic music beat', 'generate lofi beat']) {
      expect(isEmptyProjectCreateSongPrompt(prompt), prompt).toBe(true);
      expect(emptyCreateSongToolsAreUnhandled(prompt, 0, false), prompt).toBe(true);
    }
  });

  it('still allows metadata Copilot on empty projects', () => {
    expect(emptyCreateSongToolsAreUnhandled('set the key to D minor', 0, false)).toBe(false);
  });
});

describe('create_song pipeline clone safety', () => {
  it('createProject aliases arrangement from existingProject (why the store must pass a snapshot clone)', () => {
    const live = emptyProject();
    const created = createProject(createSongAction.parameters, live);
    created.arrangement[0]!.length = 99;
    expect(live.arrangement[0]!.length).toBe(99);
  });

  it('does not mutate the live empty project while generating on a clone', () => {
    const live = emptyProject();
    const frozen = cloneProjectSnapshot(live);
    const working = cloneProjectSnapshot(live);
    const actions: MusicAction[] = [{ ...createSongAction, parameters: { ...createSongAction.parameters } }];
    validateAndExpandMusicPlansActions(actions);
    const created = createProject(actions[0]!.parameters, working);
    created.arrangement[0]!.length = 99;
    // Expanded create_song params include arrangement, so createProject copies it
    // instead of aliasing working. Unexpanded params still alias (test above).
    expect(working.arrangement[0]!.length).toBe(4);
    expect(live).toEqual(frozen);
    const result = executeAIPlan(created, actions, {
      userPrompt: 'generate a lo fi beat',
      recordHistory: false
    });
    expect(live).toEqual(frozen);
    expect(projectHasGeneratedMusicalContent(frozen, result.project)).toBe(true);
    expect(result.project.tracks.length).toBeGreaterThanOrEqual(4);
    for (const trackType of ['drums', 'bass']) {
      const track = result.project.tracks.find((candidate) => candidate.type === trackType);
      expect(track, `expected generated ${trackType} track`).toBeTruthy();
      expect(track ? getTrackClips(track).flatMap((clip) => clip.notes ?? []).length : 0).toBeGreaterThan(0);
    }
    const harmonic = result.project.tracks.find((candidate) => (
      candidate.type === 'piano' || candidate.type === 'synth' || candidate.type === 'guitar'
    ));
    const texture = result.project.tracks.find((candidate) => (
      candidate.type === 'pads' || candidate.type === 'ambient' || /pad|ambient|texture/i.test(`${candidate.name} ${candidate.instrumentId ?? ''}`)
    ));
    expect(harmonic, 'expected generated harmonic track').toBeTruthy();
    expect(texture, 'expected generated texture track').toBeTruthy();
    expect(harmonic ? getTrackClips(harmonic).flatMap((clip) => clip.notes ?? []).length : 0).toBeGreaterThan(0);
    expect(texture ? getTrackClips(texture).flatMap((clip) => clip.notes ?? []).length : 0).toBeGreaterThan(0);
  });

  it('keeps prompt-driven full rock arrangements instead of collapsing them to three tracks', () => {
    const live = emptyProject();
    const actions: MusicAction[] = [{
      type: 'create_song',
      parameters: {
        musicPlan: {
          tempo: 120,
          key: 'A Minor',
          genre: 'rock',
          mood: 'emotional',
          structure: [
            { section: 'intro', bars: 4, behavior: 'minimal' },
            { section: 'verse', bars: 8, behavior: 'groove' },
            { section: 'chorus', bars: 8, behavior: 'full' },
            { section: 'bridge', bars: 4, behavior: 'full' },
            { section: 'chorus', bars: 8, behavior: 'full' },
            { section: 'outro', bars: 4, behavior: 'minimal' }
          ],
          harmony: { progression: ['Am', 'F', 'C', 'G'], rhythmPattern: 'driving', voicingMotion: 'open' },
          tracks: [
            { type: 'drums', instrumentHint: 'rockKit', density: 0.72 },
            { type: 'bass', instrumentHint: 'bass_pick', style: 'driving eighths', sync: 'kick' },
            { type: 'chords', instrumentHint: 'guitar_electric', voicing: 'wide power chords' }
          ]
        }
      }
    } as MusicAction];

    validateAndExpandMusicPlansActions(actions, 'generate rock emotional song');
    const created = createProject(actions[0]!.parameters, cloneProjectSnapshot(live));
    const result = executeAIPlan(created, actions, {
      userPrompt: 'generate rock emotional song',
      recordHistory: false
    });
    const nonEmptyTracks = result.project.tracks.filter((track) => (
      getTrackClips(track).flatMap((clip) => clip.notes ?? []).length > 0
    ));

    expect(result.project.tracks.length).toBeGreaterThan(8);
    expect(nonEmptyTracks.length).toBeGreaterThan(8);
    const fxTracks = result.project.tracks.filter((track) => track.type === 'fx');
    expect(fxTracks.length).toBeGreaterThan(0);
    for (const track of fxTracks) {
      const fxNotes = getTrackClips(track).flatMap((clip) => clip.notes ?? []);
      expect(fxNotes.length).toBeGreaterThan(0);
      expect(fxNotes.length).toBeLessThan(20);
    }
    expect(result.project.tracks.map((track) => track.name).join(' ')).not.toMatch(/\bGM\s*\d+/i);
  });
});

describe('failed generation does not commit history', () => {
  beforeEach(() => {
    projectHistory.clear();
  });

  it('leaves the snapshot and history unchanged when output is not musical', () => {
    const snapshot = emptyProject();
    const after = emptyProject({
      bpm: 99,
      key: 'D Minor',
      tracks: [drumTrack([])],
      metadata: { ...emptyProject().metadata, aiMusicPlanApplied: true }
    });
    expect(projectHasGeneratedMusicalContent(snapshot, after)).toBe(false);
    expect(() => {
      if (!projectHasGeneratedMusicalContent(snapshot, after)) {
        throw new Error(GENERATION_NO_MUSIC_ERROR);
      }
      projectHistory.execute(snapshotCommand('gen', snapshot, after), snapshot);
    }).toThrow(GENERATION_NO_MUSIC_ERROR);
    expect(projectHistory.getState().canUndo).toBe(false);
    expect(snapshot.bpm).toBe(85);
    expect(snapshot.key).toBe('A Minor');
    expect(snapshot.tracks).toEqual([]);
  });
});

describe('gated Copilot musical tools', () => {
  it('does not run createTrack or generateMIDI', async () => {
    const addTrack = vi.fn(async () => undefined);
    const updateProject = vi.fn(async () => false);
    const ctx: DawToolContext = {
      getProject: () => emptyProject(),
      updateProject,
      addTrack,
      exportStems: async () => '',
      getSelectedClipIds: () => new Set()
    };
    const createResult = await executeDawTool('createTrack', { name: 'Drums', type: 'drum' }, ctx);
    const midiResult = await executeDawTool(
      'generateMIDI',
      { trackId: 't-drums', startBar: 1, lengthBars: 8, prompt: 'lofi beat' },
      ctx
    );
    expect(createResult).toContain('gated');
    expect(midiResult).toContain('gated');
    expect(addTrack).not.toHaveBeenCalled();
    expect(updateProject).not.toHaveBeenCalled();
  });
});
