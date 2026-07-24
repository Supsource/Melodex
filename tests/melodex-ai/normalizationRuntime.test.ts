import { describe, expect, it } from 'vitest';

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
  asGenreId,
  asInstrumentId,
  asMoodId,
  createKnowledgeRuntime,
} from '../../src/melodex-ai/knowledge';
import {
  NormalizationProfileId,
  createCorpusNormalizer,
} from '../../src/melodex-ai/normalization';

function baseDoc(overrides?: Partial<CorpusDocument>): CorpusDocument {
  const t1 = asTrackId('trk.b');
  const t2 = asTrackId('trk.a');
  const doc: CorpusDocument = {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId('doc.norm'),
    metadata: {
      title: '  Norm Test  ',
      genreIds: [asGenreId('genre.jazz'), asGenreId('genre.jazz')],
      moodIds: [asMoodId('mood.chill')],
      tags: ['z', 'a', 'a'],
    },
    provenance: { source: 'test.synthetic' },
    timeline: {
      ppq: 480,
      tempoSpans: [
        { startTick: 480, bpm: 100 },
        { startTick: 0, bpm: 120 },
      ],
      meterSpans: [],
      regions: [],
      lengthTicks: 1920,
    },
    tracks: [
      {
        id: t1,
        name: 'Second',
        role: MusicalRole.Harmony,
        instrumentId: asInstrumentId('instrument.piano.bright'),
        order: 5,
      },
      {
        id: t2,
        name: 'First',
        role: MusicalRole.Lead,
        instrumentId: asInstrumentId('instrument.piano.grand'),
        order: 2,
      },
    ],
    clips: [
      {
        id: asClipId('clp.2'),
        trackId: t1,
        startTick: 0,
        lengthTicks: 960,
        kind: 'midi',
        content: {
          kind: 'midi',
          notes: [
            {
              id: asNoteEventId('nte.b'),
              startTick: 100,
              durationTicks: 50,
              pitch: 64,
              velocity: 80,
            },
            {
              id: asNoteEventId('nte.a'),
              startTick: 0,
              durationTicks: 50,
              pitch: 60,
              velocity: 80,
            },
          ],
        },
      },
      {
        id: asClipId('clp.1'),
        trackId: t2,
        startTick: 0,
        lengthTicks: 960,
        kind: 'empty',
        content: { kind: 'empty' },
      },
    ],
    harmony: { spans: [] },
    automation: [],
    relationships: [],
  };
  return { ...doc, ...overrides };
}

describe('normalization runtime', () => {
  const knowledge = createKnowledgeRuntime();

  it('orders tracks, clips, and notes deterministically', () => {
    const normalizer = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Editing,
    });
    const result = normalizer.normalize({
      document: baseDoc(),
      knowledge,
      profileId: NormalizationProfileId.Editing,
    });

    expect(result.normalized.tracks.map((t) => String(t.id))).toEqual(['trk.a', 'trk.b']);
    expect(result.normalized.tracks.map((t) => t.order)).toEqual([0, 1]);
    expect(result.normalized.clips.map((c) => String(c.id))).toEqual(['clp.1', 'clp.2']);

    const midiClip = result.normalized.clips.find((c) => c.kind === 'midi');
    expect(midiClip?.content.kind).toBe('midi');
    if (midiClip?.content.kind === 'midi') {
      expect(midiClip.content.notes.map((n) => String(n.id))).toEqual(['nte.a', 'nte.b']);
    }

    expect(result.appliedTransforms.transforms.length).toBeGreaterThan(0);
  });

  it('normalizes metadata (trim title, sort/dedupe tags and genreIds)', () => {
    const normalizer = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Training,
    });
    const result = normalizer.normalize({
      document: baseDoc(),
      knowledge,
      profileId: NormalizationProfileId.Training,
    });
    expect(result.normalized.metadata.title).toBe('Norm Test');
    expect(result.normalized.metadata.tags).toEqual(['a', 'z']);
    expect(result.normalized.metadata.genreIds?.map(String)).toEqual(['genre.jazz']);
  });

  it('is idempotent after the first pass', () => {
    const normalizer = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Training,
    });
    const ctx = {
      document: baseDoc(),
      knowledge,
      profileId: NormalizationProfileId.Training as const,
    };
    const first = normalizer.normalize(ctx);
    const second = normalizer.normalize({
      ...ctx,
      document: first.normalized,
    });
    expect(second.appliedTransforms.transforms).toHaveLength(0);
    expect(second.normalized.tracks.map((t) => t.order)).toEqual(
      first.normalized.tracks.map((t) => t.order)
    );
  });

  it('records transform log entries with ruleId/path/before/after/reason', () => {
    const normalizer = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Editing,
    });
    const result = normalizer.normalize({
      document: baseDoc(),
      knowledge,
      profileId: NormalizationProfileId.Editing,
    });
    const entry = result.appliedTransforms.transforms[0];
    expect(entry).toBeDefined();
    expect(entry?.ruleId).toBeTruthy();
    expect(entry?.path).toMatch(/^\//);
    expect(entry?.reason.length).toBeGreaterThan(0);
    expect(entry).toHaveProperty('before');
    expect(entry).toHaveProperty('after');
  });

  it('respects profile: editing does not fill mood defaults', () => {
    const doc = baseDoc({
      metadata: { title: 'No Moods' },
    });
    const defaults = { moodIds: [asMoodId('mood.happy')] };

    const editing = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Editing,
      defaults,
    });
    const editResult = editing.normalize({
      document: doc,
      knowledge,
      profileId: NormalizationProfileId.Editing,
      defaults,
    });
    expect(editResult.normalized.metadata.moodIds).toBeUndefined();

    const training = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Training,
      defaults,
    });
    const trainResult = training.normalize({
      document: doc,
      knowledge,
      profileId: NormalizationProfileId.Training,
      defaults,
    });
    expect(trainResult.normalized.metadata.moodIds?.map(String)).toEqual(['mood.happy']);
  });

  it('maps instrument aliases without inventing content', () => {
    const doc = baseDoc({
      tracks: [
        {
          id: asTrackId('trk.1'),
          name: 'Piano',
          role: MusicalRole.Lead,
          instrumentId: asInstrumentId('legacy.grand'),
          order: 0,
        },
      ],
      clips: [],
    });
    const normalizer = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Inference,
      defaults: {
        instrumentIdAliases: {
          'legacy.grand': 'instrument.piano.grand',
        },
      },
    });
    const result = normalizer.normalize({
      document: doc,
      knowledge,
      profileId: NormalizationProfileId.Inference,
      defaults: {
        instrumentIdAliases: {
          'legacy.grand': 'instrument.piano.grand',
        },
      },
    });
    expect(String(result.normalized.tracks[0]!.instrumentId)).toBe('instrument.piano.grand');
    expect(result.normalized.clips).toHaveLength(0);
  });

  it('sorts tempo spans for canonical timeline ordering', () => {
    const normalizer = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Inference,
    });
    const result = normalizer.normalize({
      document: baseDoc(),
      knowledge,
      profileId: NormalizationProfileId.Inference,
    });
    expect(result.normalized.timeline.tempoSpans.map((s) => s.startTick)).toEqual([0, 480]);
  });

  it('supports withoutRule to disable a rule', () => {
    const normalizer = createCorpusNormalizer({
      knowledge,
      profileId: NormalizationProfileId.Editing,
      disabledRuleIds: ['core.note_sorting'],
    });
    const result = normalizer.normalize({
      document: baseDoc(),
      knowledge,
      profileId: NormalizationProfileId.Editing,
    });
    const midi = result.normalized.clips.find((c) => c.kind === 'midi');
    if (midi?.content.kind === 'midi') {
      // Original order preserved when note sorting disabled (after clip reorder may move clip index)
      expect(midi.content.notes.map((n) => String(n.id))).toEqual(['nte.b', 'nte.a']);
    }
  });
});
