import { describe, expect, it } from 'vitest';

import type { MusicAction, MusicProject } from '../../src/common/types';
import { PROJECT_VERSION } from '../../src/common/types';
import {
  buildProductionPlanFromCreateSong,
} from '../../src/melodex-ai/production-plan';
import { validateGeneratedProject } from '../../src/melodex-ai/generation-validation';
import {
  generateFromProductionPlan,
  tryGenerateSongViaPfm,
} from '../../src/services/projectFoundationGeneration';
import { corpusDocumentToMusicProject } from '../../src/melodex-ai/studio-bridge';
import {
  CORPUS_SCHEMA_VERSION,
  asClipId,
  asCorpusDocumentId,
  asNoteEventId,
  asTrackId,
  type CorpusDocument,
} from '../../src/melodex-ai/corpus';
import {
  KNOWLEDGE_SCHEMA_VERSION,
  MusicalRole,
  asInstrumentId,
} from '../../src/melodex-ai/knowledge';

function createSongAction(): MusicAction {
  return {
    type: 'create_song',
    parameters: {
      genre: 'house',
      mood: 'energetic',
      bpm: 124,
      key: 'A minor',
      musicPlan: {
        tempo: 124,
        key: 'A minor',
        genre: 'house',
        mood: 'energetic',
        structure: [
          { section: 'intro', bars: 4, behavior: 'minimal' },
          { section: 'verse', bars: 8 },
          { section: 'chorus', bars: 8 },
        ],
        harmony: {
          progression: ['Am', 'F', 'C', 'G'],
          rhythmPattern: 'on-the-beat',
          voicingMotion: 'smooth',
        },
        tracks: [
          { type: 'drums', pattern: 'four-on-floor', density: 0.8 },
          { type: 'bass', style: 'sidechain' },
          { type: 'chords', voicing: 'open' },
          { type: 'melody', presence: 'hook', target: 'lead' },
        ],
        expressive: {
          melodicContour: 'arch',
          melodicRole: 'hook',
          phraseLengthBars: 4,
          dynamicArc: 'lift_to_chorus',
        },
      },
    },
  };
}

function healthyCorpus(): CorpusDocument {
  const bars = 20;
  const ticksPerBar = 480 * 4;
  const length = ticksPerBar * bars;
  const note = (id: string, pitch: number, channel: number, startTick: number) => ({
    id: asNoteEventId(id),
    startTick,
    durationTicks: 240,
    pitch,
    velocity: 80,
    channel,
  });
  const mk = (
    order: number,
    name: string,
    role: MusicalRole,
    instrument: string,
    pitch: number,
    channel: number,
  ) => {
    const tid = asTrackId(`trk.${order}`);
    return {
      track: {
        id: tid,
        name,
        role,
        instrumentId: asInstrumentId(instrument),
        order,
      },
      clip: {
        id: asClipId(`clp.${order}`),
        trackId: tid,
        startTick: 0,
        lengthTicks: length,
        kind: 'midi' as const,
        content: {
          kind: 'midi' as const,
          notes: [
            note(`nte.${order}.0`, pitch, channel, 0),
            note(`nte.${order}.8`, pitch, channel, ticksPerBar * 8),
            note(`nte.${order}.19`, pitch, channel, ticksPerBar * 19),
          ],
        },
      },
    };
  };
  const parts = [
    mk(0, 'Drums', MusicalRole.Drums, 'instrument.percussion.kit', 36, 9),
    mk(1, 'Bass', MusicalRole.Bass, 'instrument.bass.electric_finger', 36, 1),
    mk(2, 'Chords', MusicalRole.Harmony, 'instrument.piano.electric', 60, 2),
    mk(3, 'Lead', MusicalRole.Lead, 'instrument.synth.lead_square', 72, 0),
    mk(4, 'Pads', MusicalRole.Pad, 'instrument.synth.pad_new_age', 48, 3),
  ];
  return {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.pfm.healthy'),
    metadata: { title: 'Healthy' },
    provenance: { source: 'test' },
    timeline: {
      ppq: 480,
      defaultBpm: 124,
      tempoSpans: [{ startTick: 0, bpm: 124 }],
      meterSpans: [],
      regions: [],
      lengthTicks: length,
    },
    tracks: parts.map((p) => p.track),
    clips: parts.map((p) => p.clip),
    harmony: { spans: [] },
    automation: [],
    relationships: [],
  };
}

describe('ProductionPlan', () => {
  it('preserves musicPlan harmony, structure, and expressive fields', () => {
    const plan = buildProductionPlanFromCreateSong(
      createSongAction(),
      'Generate a melodic house groove.',
      { id: 'gemini', model: 'gemini-3.6-flash' },
    );
    expect(plan.schemaVersion).toBe('1.0.0');
    expect(plan.genre).toBe('house');
    expect(plan.tempoBpm).toBe(124);
    expect(plan.key).toBe('A minor');
    expect(plan.harmony.progression).toEqual(['Am', 'F', 'C', 'G']);
    expect(plan.harmony.voicingMotion).toBe('smooth');
    expect(plan.structure).toHaveLength(3);
    expect(plan.expressive?.melodicRole).toBe('hook');
    expect(plan.expressive?.melodicContour).toBe('arch');
    expect(plan.tracks.some((t) => t.type === 'drums')).toBe(true);
    expect(plan.planner?.id).toBe('gemini');
    expect(plan.bars).toBe(20);
    expect(plan.bars).toBeLessThanOrEqual(64);
  });
});

describe('GenerationValidation', () => {
  it('marks a healthy multi-track project as healthy', () => {
    const project = corpusDocumentToMusicProject(healthyCorpus());
    const report = validateGeneratedProject(project);
    expect(report.metrics.noteCount).toBeGreaterThan(0);
    expect(report.metrics.hasBass).toBe(true);
    expect(report.metrics.hasDrums).toBe(true);
    expect(report.healthy).toBe(true);
    expect(report.score).toBeGreaterThanOrEqual(70);
  });

  it('fails zero-note projects', () => {
    const empty: MusicProject = {
      version: PROJECT_VERSION,
      id: 'empty',
      name: 'Empty',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      bpm: 120,
      key: 'C major',
      timeSignature: '4/4',
      arrangement: [{ id: 's1', type: 'verse', startBar: 1, length: 8 }],
      tracks: [
        {
          id: 't1',
          name: 'Lead',
          type: 'lead',
          clips: [],
          color: '#fff',
          volume: -6,
          pan: 0,
          muted: false,
          solo: false,
          midiData: { clips: [] },
        },
      ],
      metadata: {},
      durationBars: 8,
    };
    const report = validateGeneratedProject(empty, { minTracks: 1 });
    expect(report.healthy).toBe(false);
    expect(report.failedChecks).toContain('zero_notes');
  });
});

describe('PFM orchestration', () => {
  it('skips Tansen on the launch baseline unless allowTansen is set', async () => {
    const result = await tryGenerateSongViaPfm(createSongAction(), 'house groove', {
      generate: async () => {
        throw new Error('Tansen must not be called on the launch baseline');
      },
    });
    expect(result.source).toBe('fallback');
    expect(result.project).toBeNull();
    expect(result.fallbackReason).toBe('launch_baseline_skip_tansen');
  });

  it('returns fallback when IPC reports failure', async () => {
    const result = await tryGenerateSongViaPfm(createSongAction(), 'house groove', {
      allowTansen: true,
      generate: async () => ({
        success: false,
        data: null,
        message: 'fail',
        error: 'spawn_failed',
      }),
    });
    expect(result.source).toBe('fallback');
    expect(result.project).toBeNull();
    expect(result.fallbackReason).toBeTruthy();
  });

  it('opens healthy PFM document via mock IPC', async () => {
    const doc = healthyCorpus();
    const plan = buildProductionPlanFromCreateSong(
      createSongAction(),
      'melodic house',
    );
    const result = await generateFromProductionPlan(plan, {
      allowTansen: true,
      generate: async () => ({
        success: true,
        data: {
          ok: true,
          document: doc as unknown as Record<string, never>,
          metrics: {
            inferenceMs: 120,
            trackCount: 5,
            noteCount: 5,
            clipCount: 5,
            usedCheckpoint: false,
          },
        },
        message: 'ok',
      }),
    });
    expect(result.source).toBe('pfm');
    expect(result.project).not.toBeNull();
    expect(result.project!.tracks.length).toBeGreaterThanOrEqual(5);
    expect(result.validation?.healthy).toBe(true);
    expect(result.project!.metadata.generationSource).toBe('pfm');
  });

  it('falls back when validation is unhealthy', async () => {
    const bad = healthyCorpus();
    // strip all notes
    bad.clips = bad.clips.map((c) => ({
      ...c,
      content: { kind: 'midi' as const, notes: [] },
    }));
    const plan = buildProductionPlanFromCreateSong(createSongAction(), 'x');
    const result = await generateFromProductionPlan(plan, {
      allowTansen: true,
      generate: async () => ({
        success: true,
        data: {
          ok: true,
          document: bad as unknown as Record<string, never>,
          metrics: {
            inferenceMs: 10,
            trackCount: 5,
            noteCount: 0,
            clipCount: 5,
            usedCheckpoint: true,
          },
        },
        message: 'ok',
      }),
    });
    expect(result.source).toBe('fallback');
    expect(result.fallbackReason).toContain('generation_unhealthy');
  });

  it('preserves Tansen corpus generationSource on the Brain report', async () => {
    const doc = healthyCorpus();
    doc.extensions = {
      projectFoundation: {
        generationSource: 'tansen',
        melodySource: 'model_generated',
        bassFromModel: true,
      },
    };
    const plan = buildProductionPlanFromCreateSong(createSongAction(), 'lofi');
    const result = await generateFromProductionPlan(plan, {
      allowTansen: true,
      generate: async () => ({
        success: true,
        data: {
          ok: true,
          document: doc as unknown as Record<string, never>,
          metrics: {
            inferenceMs: 4500,
            trackCount: 5,
            noteCount: 5,
            clipCount: 5,
            usedCheckpoint: true,
            device: 'cpu',
          },
        },
        message: 'ok',
      }),
    });
    expect(result.source).toBe('pfm');
    expect(result.project!.metadata.generationSource).toBe('tansen');
    const report = result.project!.metadata.producerBrainReport as {
      source?: string;
      melodySource?: string;
      bassFromModel?: boolean;
      device?: string;
      checkpoint?: string;
    };
    expect(report.source).toBe('tansen');
    expect(report.melodySource).toBe('model_generated');
    expect(report.bassFromModel).toBe(true);
    expect(report.device).toBe('cpu');
  });
});
