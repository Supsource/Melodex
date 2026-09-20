import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { PROJECT_VERSION, type MusicAction, type MusicProject } from '../src/common/types';
import { getTrackClips } from '../src/common/tracks';
import { resolveClipNotes } from '../src/common/patterns';
import { createProject, executeAIPlan } from '../src/services/aiPlan';
import { enforceInstrumentIntent, userFacingPromptForInstrumentIntent } from '../src/services/aiInterpreter';
import { validateAndExpandMusicPlansActions } from '../src/services/musicPlan';
import { exportProjectMidi } from '../src/services/midiExportService';
import { tryGenerateSongViaPfm } from '../src/services/projectFoundationGeneration';
import {
  LAUNCH_BASELINE_SKIP_TANSEN,
  LAUNCH_GENERATION_BASELINE,
  remapLaunchOrchestrationTrack,
} from '../src/services/launchGenerationBaseline';

const STRUCTURE = [
  { section: 'intro' as const, bars: 7 },
  { section: 'verse' as const, bars: 14 },
  { section: 'chorus' as const, bars: 14 },
  { section: 'bridge' as const, bars: 11 },
  { section: 'outro' as const, bars: 7 },
];

const TOTAL_BARS = STRUCTURE.reduce((sum, section) => sum + section.bars, 0);

function emptyProject(): MusicProject {
  const now = new Date().toISOString();
  return {
    version: PROJECT_VERSION,
    id: 'launch-empty',
    name: 'Untitled',
    createdAt: now,
    updatedAt: now,
    bpm: 85,
    key: 'A minor',
    timeSignature: '4/4',
    durationBars: 32,
    tracks: [],
    arrangement: [
      { id: 's1', type: 'intro', startBar: 1, length: 4 },
      { id: 's2', type: 'verse', startBar: 5, length: 8 },
    ],
    metadata: { style: 'lofi', mood: 'chill' },
  };
}

function noteCount(track: MusicProject['tracks'][number], project: MusicProject): number {
  return getTrackClips(track).reduce((sum, clip) => sum + resolveClipNotes(clip, project).length, 0);
}

describe('launch generation baseline', () => {
  it('injects sitar onto create_song melody instead of treating it as a generic lead', () => {
    const response = enforceInstrumentIntent(
      'create a dark trap beat with a subtle sitar',
      emptyProject(),
      {
        actions: [{ type: 'create_song', parameters: { genre: 'hiphop', mood: 'dark', bpm: 140, key: 'A minor' }, reasoning: 'new song' }],
        explanation: 'Created a song',
        changes: [],
        affectedTracks: [],
        affectedBars: [],
        provider: 'anthropic',
        model: 'test',
      },
    );
    const createSong = response.actions.find((action) => action.type === 'create_song');
    const planTracks = (createSong?.parameters.musicPlan as { tracks?: Array<{ instrumentHint?: string; type?: string }> } | undefined)?.tracks ?? [];
    expect(planTracks.some((track) => track.instrumentHint === 'sitar')).toBe(true);
    expect(response.actions.filter((action) => action.type === 'add_instrument')).toHaveLength(0);
  });

  it('does not stack extra instruments from STUDIO LIBRARY text onto create_song', () => {
    expect(
      userFacingPromptForInstrumentIntent(
        'create a chill lofi beat\n\nSTUDIO LIBRARY (workspace — prefer these assets):\nRelevant MIDI clips:\n  - chords · Lofi Piano Chorus\n  - pads · Lofi Synth Lead',
      ),
    ).toBe('create a chill lofi beat');

    const response = enforceInstrumentIntent(
      'create a chill lofi beat\n\nSTUDIO LIBRARY (workspace — prefer these assets):\nPads (pad_warm), Rhodes, Lofi Synth Lead, Lofi Piano Chorus',
      emptyProject(),
      {
        actions: [{ type: 'create_song', parameters: { genre: 'lofi', mood: 'chill' }, reasoning: 'new song' }],
        explanation: 'Created a song',
        changes: [],
        affectedTracks: [],
        affectedBars: [],
        provider: 'anthropic',
        model: 'test',
      },
    );
    expect(response.actions.map((action) => action.type)).toEqual(['create_song']);
  });

  it('remaps shaker drums onto a kit and keeps synth chords as synths', () => {
    const drums = remapLaunchOrchestrationTrack({
      role: 'drums',
      name: 'Shaker Percussion',
      trackType: 'drums',
      instrumentId: 'percussion_shaker',
    });
    expect(drums.instrumentId).toBe('dustyDrums');
    expect(drums.trackType).toBe('drums');

    const chords = remapLaunchOrchestrationTrack({
      role: 'harmonicFoundation',
      name: 'Analog Synth',
      trackType: 'synth',
      instrumentId: 'synth_analog',
    });
    expect(chords.trackType).toBe('synth');
    expect(chords.instrumentId).toBe('synth_analog');
  });

  it('does not call Tansen for production create_song', async () => {
    const action: MusicAction = {
      type: 'create_song',
      parameters: { genre: 'lofi', mood: 'chill', bpm: 85, key: 'A minor' },
    };
    const result = await tryGenerateSongViaPfm(action, 'generate a chill lofi beat', {
      generate: async () => {
        throw new Error('Tansen must not run on the launch baseline');
      },
    });
    expect(result.source).toBe('fallback');
    expect(result.project).toBeNull();
    expect(result.fallbackReason).toBe(LAUNCH_BASELINE_SKIP_TANSEN);
  });

  it('generates a full-length chill lofi song through core-music', async () => {
    const actions: MusicAction[] = [
      {
        type: 'create_song',
        parameters: {
          genre: 'lofi',
          mood: 'chill',
          bpm: 85,
          key: 'A minor',
          lengthBars: TOTAL_BARS,
          musicPlan: {
            tempo: 85,
            key: 'A minor',
            genre: 'lofi',
            mood: 'chill',
            durationMinutes: 2.5,
            structure: STRUCTURE,
            harmony: {
              progression: ['Am', 'F', 'C', 'G'],
              rhythmPattern: 'on-the-beat',
            },
            tracks: [
              { type: 'drums' },
              { type: 'bass' },
              { type: 'chords' },
              { type: 'melody' },
            ],
          },
        },
      },
      {
        type: 'add_instrument',
        parameters: { trackType: 'lead', trackName: 'Lead', instrument: 'lead' },
        reasoning: 'studio-library false positive',
      },
      {
        type: 'add_instrument',
        parameters: { trackType: 'piano', trackName: 'Piano', instrument: 'piano' },
        reasoning: 'studio-library false positive',
      },
    ];
    validateAndExpandMusicPlansActions(actions);
    const created = createProject(actions[0]!.parameters, emptyProject());
    created.metadata.generationSource = 'core-music';
    const { project } = executeAIPlan(created, actions, {
      userPrompt: 'generate a chill lofi beat',
      recordHistory: false,
    });

    const arrangementBars = project.arrangement.reduce((sum, section) => sum + section.length, 0);
    expect(project.durationBars).toBeGreaterThanOrEqual(TOTAL_BARS);
    expect(arrangementBars).toBeGreaterThanOrEqual(TOTAL_BARS);
    expect(project.metadata.generationSource).toBe('core-music');
    expect(project.metadata.launchBaseline).toBe(true);
    expect(project.metadata.polishApplied).toBe(true);
    expect(project.metadata.performanceBrainApplied).toBe(true);
    expect(project.metadata.arrangementTimelineApplied).toBe(false);
    expect(project.tracks.some((track) => track.muted)).toBe(false);
    expect(project.tracks.some((track) => (track.rendererId ?? '').startsWith('sampled:'))).toBe(true);

    const drums = project.tracks.find((track) => track.type === 'drums' || track.role === 'drums');
    const bass = project.tracks.find((track) => track.type === 'bass' || track.role === 'bass');
    const harmony = project.tracks.find((track) => (
      track.role === 'harmony'
      || track.type === 'piano'
      || track.type === 'electric_piano'
      || track.type === 'organ'
      || track.type === 'guitar'
      || track.type === 'synth'
      || /piano|chord|keys|guitar|rhodes|felt/i.test(`${track.name} ${track.instrumentId ?? ''}`)
    ));
    const melody = project.tracks.find(
      (track) => track.role === 'lead' || track.role === 'melody' || track.type === 'lead' || track.type === 'melody',
    );
    const trackSummary = project.tracks.map((track) => `${track.type}:${track.name}:${noteCount(track, project)}`).join(', ');
    expect(drums, `drums in [${trackSummary}]`).toBeTruthy();
    expect(bass, `bass in [${trackSummary}]`).toBeTruthy();
    expect(harmony, `chords/harmony in [${trackSummary}]`).toBeTruthy();
    expect(melody, `melody in [${trackSummary}]`).toBeTruthy();
    expect(noteCount(drums!, project)).toBeGreaterThan(0);
    expect(noteCount(bass!, project)).toBeGreaterThan(0);
    expect(noteCount(harmony!, project)).toBeGreaterThan(0);
    expect(noteCount(melody!, project)).toBeGreaterThan(0);
    expect(project.tracks.filter((track) => track.type === 'lead').length).toBe(1);
    expect(project.tracks.some((track) => track.name === 'Lead' || track.name === 'Piano')).toBe(false);

    const dir = await mkdtemp(join(tmpdir(), 'melodex-launch-midi-'));
    try {
      const exported = await exportProjectMidi(project, dir);
      expect(exported.files.some((file) => file.endsWith('all tracks.mid'))).toBe(true);
      expect(exported.files.length).toBeGreaterThan(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
