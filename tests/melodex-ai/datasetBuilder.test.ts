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
  asInstrumentId,
} from '../../src/melodex-ai/knowledge';
import {
  createDatasetBuilder,
  DATASET_BUILDER_SCHEMA_VERSION,
  VOCABULARY_MANIFEST_VERSION,
  packDocumentStream,
} from '../../src/melodex-ai/dataset-builder';
import { createCorpusTokenizer, TOKENIZER_SCHEMA_VERSION } from '../../src/melodex-ai/tokenizer';

function makeDoc(id: string, noteCount: number): CorpusDocument {
  const trackId = asTrackId('trk.1');
  const notes = Array.from({ length: noteCount }, (_, i) => ({
    id: asNoteEventId(`nte.${id}.${i}`),
    startTick: i * 120,
    durationTicks: 100,
    pitch: 60 + (i % 12),
    velocity: 80,
  }));

  return {
    schema: {
      corpusSchemaVersion: CORPUS_SCHEMA_VERSION,
      knowledgeSchemaVersion: KNOWLEDGE_SCHEMA_VERSION,
    },
    id: asCorpusDocumentId(id),
    metadata: { title: `Doc ${id}` },
    provenance: { source: 'test.synthetic' },
    timeline: {
      ppq: 480,
      defaultBpm: 120,
      tempoSpans: [{ startTick: 0, bpm: 120 }],
      meterSpans: [],
      regions: [],
      lengthTicks: Math.max(480, noteCount * 120),
    },
    tracks: [
      {
        id: trackId,
        name: 'Piano',
        role: MusicalRole.Harmony,
        instrumentId: asInstrumentId('instrument.piano.grand'),
        order: 0,
      },
    ],
    clips: [
      {
        id: asClipId(`clp.${id}`),
        trackId,
        startTick: 0,
        lengthTicks: Math.max(480, noteCount * 120),
        kind: 'midi',
        content: { kind: 'midi', notes },
      },
    ],
    harmony: { spans: [] },
    automation: [],
    relationships: [],
  };
}

describe('training dataset builder', () => {
  const createdAt = '2026-01-01T00:00:00.000Z';

  it('builds deterministic shards and manifests', () => {
    const builder = createDatasetBuilder({
      datasetId: 'training.synthetic.v1',
      createdAt,
      shardSizeSequences: 2,
      packing: { mode: 'document', contextLength: 256 },
      split: { mode: 'metadata' },
      sourceDatasets: ['dataset.maestro'],
    });

    builder
      .add(makeDoc('doc.b', 3), { split: 'train' })
      .add(makeDoc('doc.a', 2), { split: 'train' })
      .add(makeDoc('doc.c', 1), { split: 'validation' });

    const build = builder.build();

    expect(build.manifest.datasetId).toBe('training.synthetic.v1');
    expect(build.manifest.createdAt).toBe(createdAt);
    expect(build.manifest.tokenizerVersion).toBe(TOKENIZER_SCHEMA_VERSION);
    expect(build.manifest.corpusSchemaVersion).toBe(CORPUS_SCHEMA_VERSION);
    expect(build.manifest.vocabularyVersion).toBe(VOCABULARY_MANIFEST_VERSION);
    expect(build.manifest.knowledgeCatalogVersion).toBe(KNOWLEDGE_SCHEMA_VERSION);
    expect(build.manifest.datasetBuilderVersion).toBe(DATASET_BUILDER_SCHEMA_VERSION);
    expect(build.manifest.sourceDatasets).toEqual([
      'dataset.maestro',
      'test.synthetic',
    ]);
    expect(build.manifest.shardIds.length).toBeGreaterThan(0);

    expect(build.vocabularyManifest.eosId).toBe(1);
    expect(build.vocabularyManifest.padId).toBe(0);
    expect(build.statistics.documentCount).toBe(3);
    expect(build.statistics.documentsPerSplit.train).toBe(2);
    expect(build.statistics.documentsPerSplit.validation).toBe(1);

    // Sequences sorted by document id within split
    const trainShard = build.shards.find((s) => s.split === 'train');
    expect(trainShard?.sequences[0]?.documentId).toBe('doc.a');
  });

  it('is byte-identical across identical builds (reproducibility)', () => {
    const make = () => {
      const b = createDatasetBuilder({
        datasetId: 'training.repro.v1',
        createdAt,
        shardSizeSequences: 3,
        packing: { mode: 'fixed', contextLength: 64, insertEos: true },
        split: { mode: 'ratios', ratios: { train: 0.5, validation: 0.25, test: 0.25 } },
      });
      // Add in different order — must not affect output
      b.add(makeDoc('doc.z', 4));
      b.add(makeDoc('doc.a', 5));
      b.add(makeDoc('doc.m', 2));
      return b.build().serialize();
    };

    expect(make()).toBe(make());
  });

  it('respects imported split metadata (MAESTRO-style)', () => {
    const builder = createDatasetBuilder({
      datasetId: 'training.maestro-style',
      createdAt,
      packing: { mode: 'document', contextLength: 128 },
      split: { mode: 'explicit' },
      shardSizeSequences: 10,
    });

    builder.add(makeDoc('doc.train', 2), {
      split: 'train',
      sourceDataset: 'dataset.maestro',
    });
    builder.add(makeDoc('doc.val', 2), { split: 'validation' });
    builder.add(makeDoc('doc.test', 2), { split: 'test' });

    const build = builder.build();
    expect(build.statistics.documentsPerSplit).toEqual({
      train: 1,
      validation: 1,
      test: 1,
    });
    expect(build.shards.map((s) => s.split).sort()).toEqual([
      'test',
      'train',
      'validation',
    ]);
  });

  it('packs fixed and sliding windows', () => {
    const tokenizer = createCorpusTokenizer();
    const tok = tokenizer.tokenize(makeDoc('doc.pack', 20));

    const fixed = packDocumentStream(
      {
        documentId: 'doc.pack',
        typeIds: tok.typeIds,
        payloads: tok.payloads,
      },
      { mode: 'fixed', contextLength: 32, insertEos: true }
    );
    expect(fixed.length).toBeGreaterThan(1);
    expect(fixed.every((s) => s.typeIds.length === 32)).toBe(true);

    const sliding = packDocumentStream(
      {
        documentId: 'doc.pack',
        typeIds: tok.typeIds,
        payloads: tok.payloads,
      },
      { mode: 'sliding', contextLength: 32, stride: 16, insertEos: true }
    );
    expect(sliding.length).toBeGreaterThan(fixed.length);
    expect(sliding[0]?.windowIndex).toBe(0);
    expect(sliding[1]?.windowIndex).toBe(1);
  });

  it('inserts EOS and pads short sequences', () => {
    const tokenizer = createCorpusTokenizer();
    // Strip trailing EOS from tokenizer then let packer add it
    const tok = tokenizer.tokenize(makeDoc('doc.eos', 1));
    const typeIds = tok.typeIds.slice(0, -1);
    const payloads = tok.payloads.slice(0, -1);

    const packed = packDocumentStream(
      { documentId: 'doc.eos', typeIds, payloads },
      { mode: 'document', contextLength: 64, insertEos: true, padId: 0 }
    );
    expect(packed).toHaveLength(1);
    expect(packed[0]?.typeIds[packed[0]!.validTokenCount - 1]).toBe(1); // EOS
    expect(packed[0]?.typeIds.length).toBe(64);
    expect(packed[0]?.typeIds[63]).toBe(0); // PAD
  });

  it('shards by configurable size', () => {
    const builder = createDatasetBuilder({
      datasetId: 'training.shards',
      createdAt,
      shardSizeSequences: 1,
      packing: { mode: 'document', contextLength: 128 },
      split: { mode: 'metadata', defaultSplit: 'train' },
    });
    builder.add(makeDoc('doc.1', 1));
    builder.add(makeDoc('doc.2', 1));
    builder.add(makeDoc('doc.3', 1));
    const build = builder.build();
    expect(build.shards.filter((s) => s.split === 'train')).toHaveLength(3);
    expect(build.shards[0]?.id).toBe('train-00000');
    expect(build.shards[1]?.id).toBe('train-00001');
  });
});
