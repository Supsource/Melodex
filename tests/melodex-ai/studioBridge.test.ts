import { describe, expect, it } from 'vitest';

import {
  CORPUS_SCHEMA_VERSION,
  asClipId,
  asCorpusDocumentId,
  asHarmonySpanId,
  asNoteEventId,
  asTrackId,
  type CorpusDocument,
} from '../../src/melodex-ai/corpus';
import {
  KNOWLEDGE_SCHEMA_VERSION,
  MusicalRole,
  asInstrumentId,
  asScaleId,
  createKnowledgeRuntime,
} from '../../src/melodex-ai/knowledge';
import { createCorpusValidator } from '../../src/melodex-ai/validation';
import { corpusDocumentToMusicProject } from '../../src/melodex-ai/studio-bridge';
import { buildRenderSchedule } from '../../src/common/renderSchedule';
import { isFileAudioSource, isLegacyStemAudioTrack } from '../../src/common/playback';

function ideaDocument(): CorpusDocument {
  const drums = asTrackId('trk.0');
  const bass = asTrackId('trk.1');
  const chords = asTrackId('trk.2');
  const lead = asTrackId('trk.3');
  const pads = asTrackId('trk.4');
  const length = 480 * 4 * 8;

  const mkMidi = (trackId: ReturnType<typeof asTrackId>, clipN: number, pitch: number) => ({
    id: asClipId(`clp.${clipN}`),
    trackId,
    startTick: 0,
    lengthTicks: length,
    kind: 'midi' as const,
    name: `clip-${clipN}`,
    content: {
      kind: 'midi' as const,
      notes: [
        {
          id: asNoteEventId(`nte.${clipN}.0`),
          startTick: 0,
          durationTicks: 480,
          pitch,
          velocity: 80,
          channel: clipN === 0 ? 9 : clipN,
        },
      ],
    },
  });

  return {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.pfm.test'),
    metadata: {
      title: 'Melodic house groove',
      genreIds: ['genre.electronic'],
      moodIds: ['mood.chill'],
      tags: ['project_foundation_v0', 'editable', 'no_audio', 'no_lyrics'],
    },
    provenance: {
      source: 'model.project_foundation_v0',
      license: { spdxOrLabel: 'generated' },
    },
    timeline: {
      ppq: 480,
      defaultBpm: 124,
      tempoSpans: [{ startTick: 0, bpm: 124 }],
      meterSpans: [
        {
          startTick: 0,
          timeSignatureId: 'time_signature.4_4',
          numerator: 4,
          denominator: 4,
        },
      ],
      regions: [],
      lengthTicks: length,
    },
    tracks: [
      {
        id: drums,
        name: 'Drums',
        role: MusicalRole.Drums,
        instrumentId: asInstrumentId('instrument.percussion.kit'),
        order: 0,
      },
      {
        id: bass,
        name: 'Bass',
        role: MusicalRole.Bass,
        instrumentId: asInstrumentId('instrument.bass.electric_finger'),
        order: 1,
      },
      {
        id: chords,
        name: 'Chords',
        role: MusicalRole.Harmony,
        instrumentId: asInstrumentId('instrument.piano.electric'),
        order: 2,
      },
      {
        id: lead,
        name: 'Lead',
        role: MusicalRole.Lead,
        instrumentId: asInstrumentId('instrument.synth.lead_square'),
        order: 3,
      },
      {
        id: pads,
        name: 'Pads',
        role: MusicalRole.Pad,
        instrumentId: asInstrumentId('instrument.synth.pad_new_age'),
        order: 4,
      },
    ],
    clips: [
      mkMidi(drums, 0, 36),
      mkMidi(bass, 1, 36),
      mkMidi(chords, 2, 60),
      mkMidi(lead, 3, 72),
      mkMidi(pads, 4, 48),
    ],
    harmony: {
      spans: [
        {
          id: asHarmonySpanId('hrm.key.0'),
          span: { startTick: 0, lengthTicks: length },
          root: 9,
          romanOrFunction: 'A minor',
          scaleId: asScaleId('scale.natural_minor'),
        },
      ],
    },
    automation: [],
    relationships: [],
    extensions: {
      projectFoundation: {
        version: '0',
        bars: 8,
        generationSource: 'tansen',
        melodySource: 'model_generated',
        bassFromModel: true,
        chordsFromModel: true,
        drumsSource: 'recipe',
        tansenVersion: '1.1.0-local-pitch',
      },
    },
  };
}

describe('studio-bridge / corpusDocumentToMusicProject', () => {
  const knowledge = createKnowledgeRuntime();
  const validator = createCorpusValidator({ knowledge });

  it('validates a PFM-shaped CorpusDocument', () => {
    const doc = ideaDocument();
    const result = validator.validate({ document: doc, knowledge });
    expect(result.valid).toBe(true);
  });

  it('converts to an editable multi-track MusicProject', () => {
    const project = corpusDocumentToMusicProject(ideaDocument(), {
      now: '2026-07-25T00:00:00.000Z',
    });
    expect(project.tracks.length).toBe(5);
    expect(project.bpm).toBe(124);
    expect(project.key).toBe('A minor');
    expect(project.durationBars).toBe(8);
    expect(project.metadata.noAudio).toBe(true);
    expect(project.metadata.noLyrics).toBe(true);
    const noteCounts = project.tracks.map((t) =>
      t.clips.reduce((n, c) => n + c.notes.length, 0),
    );
    expect(noteCounts.every((n) => n >= 1)).toBe(true);
    expect(project.tracks.map((t) => t.type)).toEqual([
      'drums',
      'bass',
      'piano',
      'lead',
      'pads',
    ]);
    expect(project.tracks.find((t) => t.type === 'lead')?.role).toBe('lead');
    expect(project.metadata.generationSource).toBe('tansen');
    expect(project.metadata.melodySource).toBe('model_generated');
    expect(project.metadata.bassFromModel).toBe(true);
    expect(project.metadata.drumsSource).toBe('recipe');
    expect(project.tracks.find((t) => t.type === 'lead')?.source).toBe('model_generated');
    expect(project.tracks.find((t) => t.type === 'bass')?.source).toBe('model_generated');
    expect(project.tracks.find((t) => t.type === 'piano')?.source).toBe('model_generated');
    expect(project.tracks.find((t) => t.type === 'drums')?.source).toBe('recipe');
    expect(project.tracks.find((t) => t.type === 'pads')?.source).toBe('recipe');
    for (const track of project.tracks) {
      expect(isFileAudioSource(track.source), track.name).toBe(false);
      expect(isLegacyStemAudioTrack(track), track.name).toBe(false);
    }
    expect(buildRenderSchedule(project).notes.length).toBeGreaterThan(0);
  });
});
