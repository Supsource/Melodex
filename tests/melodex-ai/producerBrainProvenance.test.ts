import { describe, expect, it } from 'vitest';

import type { MusicProject, Track } from '../../src/common/types';
import { buildProducerBrainReport, reportFromProject } from '../../src/melodex-ai/producer-brain-report';
import { corpusDocumentToMusicProject } from '../../src/melodex-ai/studio-bridge';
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
} from '../../src/melodex-ai/knowledge';

function tansenDocument(): CorpusDocument {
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
    id: asCorpusDocumentId('doc.tansen.prov'),
    metadata: { title: 'Tansen provenance' },
    provenance: { source: 'model.tansen', license: { spdxOrLabel: 'generated' } },
    timeline: {
      ppq: 480,
      defaultBpm: 88,
      tempoSpans: [{ startTick: 0, bpm: 88 }],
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
        name: 'Dusty Drums',
        role: MusicalRole.Drums,
        instrumentId: asInstrumentId('dustyDrums'),
        order: 0,
      },
      {
        id: bass,
        name: 'Lo-fi Sub',
        role: MusicalRole.Bass,
        instrumentId: asInstrumentId('lofiSubBass'),
        order: 1,
      },
      {
        id: chords,
        name: 'Rhodes',
        role: MusicalRole.Harmony,
        instrumentId: asInstrumentId('rhodes'),
        order: 2,
      },
      {
        id: lead,
        name: 'Soft Lead',
        role: MusicalRole.Lead,
        instrumentId: asInstrumentId('softLead'),
        order: 3,
      },
      {
        id: pads,
        name: 'Tape Pad',
        role: MusicalRole.Pad,
        instrumentId: asInstrumentId('tapePad'),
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

describe('Producer Brain provenance', () => {
  it('does not treat Tansen corpus authorship as unknown or forced pfm', () => {
    const project = corpusDocumentToMusicProject(tansenDocument());
    const report = buildProducerBrainReport({
      source: 'pfm',
      corpusDocument: tansenDocument(),
      project,
    });
    expect(report.source).toBe('tansen');
    expect(report.generationSource).toBe('tansen');
    expect(report.melodySource).toBe('model_generated');
    expect(report.bassFromModel).toBe(true);
    expect(report.chordsFromModel).toBe(true);
    expect(report.drumsSource).toBe('recipe');
    expect(report.source).not.toBe('unknown');
    expect(report.source).not.toBe('pfm');
  });

  it('reconstructs tansen from metadata when the stored report is missing', () => {
    const project = corpusDocumentToMusicProject(tansenDocument());
    const stripped: MusicProject = {
      ...project,
      metadata: {
        ...project.metadata,
        generationSource: 'tansen',
        melodySource: 'model_generated',
        bassFromModel: true,
      },
    };
    delete stripped.metadata.producerBrainReport;
    const report = reportFromProject(stripped);
    expect(report.source).toBe('tansen');
    expect(report.source).not.toBe('unknown');
    expect(report.melodySource).toBe('model_generated');
  });

  it('keeps TES melody on the lead-role track and drums as recipe', () => {
    const project = corpusDocumentToMusicProject(tansenDocument());
    const lead = project.tracks.find((t: Track) => t.role === 'lead');
    const drums = project.tracks.find((t: Track) => t.role === 'drums');
    expect(lead?.name).toBe('Soft Lead');
    expect(lead?.source).toBe('model_generated');
    expect(lead?.clips.some((c) => c.notes.length > 0)).toBe(true);
    expect(drums?.source).toBe('recipe');
    const rows = buildProducerBrainReport({
      source: 'tansen',
      project,
      corpusDocument: tansenDocument(),
    }).tracks;
    expect(rows?.find((t) => t.role === 'lead')?.source).toBe('model_generated');
    expect(rows?.find((t) => t.role === 'drums')?.source).toBe('recipe');
  });
});
