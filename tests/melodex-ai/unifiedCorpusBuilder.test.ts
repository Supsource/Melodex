import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  createUnifiedCorpusBuilder,
  UNIFIED_CORPUS_SCHEMA_VERSION,
} from '../../src/melodex-ai/corpus-builder';
import { writeSyntheticMaestroFixture } from '../../src/melodex-ai/importers/maestro';
import { writeSyntheticPop909Fixture } from '../../src/melodex-ai/importers/pop909';
import { writeSyntheticSlakh2100Fixture } from '../../src/melodex-ai/importers/slakh2100';
import { createKnowledgeRuntime } from '../../src/melodex-ai/knowledge';

const tempDirs: string[] = [];

function makeRoots(): {
  maestro: string;
  pop909: string;
  slakh: string;
} {
  const maestro = mkdtempSync(join(tmpdir(), 'unified-maestro-'));
  const pop909 = mkdtempSync(join(tmpdir(), 'unified-pop909-'));
  const slakh = mkdtempSync(join(tmpdir(), 'unified-slakh-'));
  tempDirs.push(maestro, pop909, slakh);
  writeSyntheticMaestroFixture({ rootDir: maestro });
  writeSyntheticPop909Fixture({ rootDir: pop909 });
  writeSyntheticSlakh2100Fixture({ rootDir: slakh });
  return { maestro, pop909, slakh };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('Unified Music Corpus Builder', () => {
  const createdAt = '2026-01-01T00:00:00.000Z';

  it('merges MAESTRO + POP909 + Slakh2100 into one corpus', async () => {
    const roots = makeRoots();
    const knowledge = createKnowledgeRuntime();
    const builder = createUnifiedCorpusBuilder({
      corpusId: 'corpus.unified.smoke',
      createdAt,
      knowledge,
      sources: {
        maestro: { rootDir: roots.maestro, importOptions: { limit: 2 } },
        pop909: { rootDir: roots.pop909, importOptions: { limit: 2 } },
        slakh2100: { rootDir: roots.slakh, importOptions: { limit: 2 } },
      },
    });

    const corpus = await builder.build();

    expect(corpus.schemaVersion).toBe(UNIFIED_CORPUS_SCHEMA_VERSION);
    // 1 MAESTRO + 1 POP909 + 1 Slakh (each fixture has one successful import)
    expect(corpus.documents.length).toBe(3);
    expect(corpus.sourceSummaries).toHaveLength(3);

    const sources = new Set(corpus.documents.map((d) => d.provenance.source));
    expect(sources).toEqual(
      new Set(['dataset.maestro', 'dataset.pop909', 'dataset.slakh2100'])
    );

    for (const doc of corpus.documents) {
      expect(doc.provenance.sourceItemId).toBeTruthy();
      expect(doc.provenance.license?.spdxOrLabel).toBeTruthy();
      expect(doc.provenance.transformHistory?.some((s) => s.step === 'unified.corpus.merge')).toBe(
        true
      );
      expect(doc.metadata.tags).toContain('unified_corpus');
    }

    const maestro = corpus.documents.find((d) => d.provenance.source === 'dataset.maestro');
    expect(maestro?.provenance.attribution?.name).toContain('Bach');
  });

  it('produces unified reports with required metrics', async () => {
    const roots = makeRoots();
    const corpus = await createUnifiedCorpusBuilder({
      corpusId: 'corpus.unified.report',
      createdAt,
      sources: {
        maestro: { rootDir: roots.maestro },
        pop909: { rootDir: roots.pop909 },
        slakh2100: { rootDir: roots.slakh },
      },
    }).build();

    const r = corpus.report;
    expect(r.kind).toBe('unified_corpus');
    expect(r.documentCount).toBe(3);
    expect(r.datasetDistribution.unique).toBe(3);
    expect(r.datasetDistribution.counts['dataset.maestro']).toBe(1);
    expect(r.instruments.unique).toBeGreaterThan(0);
    expect(r.tempos.count).toBeGreaterThan(0);
    expect(r.timeSignatures.unique).toBeGreaterThan(0);
    expect(r.noteCounts.count).toBe(3);
    expect(r.averageTracks).toBeGreaterThan(0);
    expect(r.averageProjectLengthTicks).toBeGreaterThan(0);
    expect(r.totals.notes).toBeGreaterThan(0);
    expect(r.provenanceIndex).toHaveLength(3);
    expect(r.datasetAnalytics.kind).toBe('dataset');

    // POP909 fixture includes key annotations → keys coverage
    expect(r.keys.total).toBeGreaterThan(0);
  });

  it('is deterministic across repeated builds', async () => {
    const roots = makeRoots();
    const make = () =>
      createUnifiedCorpusBuilder({
        corpusId: 'corpus.unified.repro',
        createdAt,
        sources: {
          maestro: { rootDir: roots.maestro },
          pop909: { rootDir: roots.pop909 },
          slakh2100: { rootDir: roots.slakh },
        },
      }).build();

    const a = await make();
    const b = await make();
    expect(a.serializeReport()).toBe(b.serializeReport());
    expect(a.documents.map((d) => d.id)).toEqual(b.documents.map((d) => d.id));
  });

  it('feeds Dataset Builder as single source of truth', async () => {
    const roots = makeRoots();
    const corpus = await createUnifiedCorpusBuilder({
      corpusId: 'corpus.unified.training',
      createdAt,
      sources: {
        maestro: { rootDir: roots.maestro },
        pop909: { rootDir: roots.pop909 },
        slakh2100: { rootDir: roots.slakh },
      },
    }).build();

    const training = corpus.toDatasetBuild({
      packing: { mode: 'document', contextLength: 256 },
    });

    expect(training.manifest.datasetId).toBe('corpus.unified.training');
    expect(training.manifest.sourceDatasets).toEqual([
      'dataset.maestro',
      'dataset.pop909',
      'dataset.slakh2100',
    ]);
    expect(training.statistics.documentCount).toBe(3);
    expect(training.shards.length).toBeGreaterThan(0);
  });

  it('allows subsetting sources', async () => {
    const roots = makeRoots();
    const corpus = await createUnifiedCorpusBuilder({
      corpusId: 'corpus.unified.slakh-only',
      createdAt,
      sources: {
        slakh2100: { rootDir: roots.slakh },
      },
    }).build();

    expect(corpus.documents).toHaveLength(1);
    expect(corpus.documents[0]?.provenance.source).toBe('dataset.slakh2100');
    expect(corpus.report.datasetDistribution.unique).toBe(1);
  });

  it('exposes a serializable unified report', async () => {
    const roots = makeRoots();
    const corpus = await createUnifiedCorpusBuilder({
      corpusId: 'corpus.unified.example',
      createdAt,
      sources: {
        maestro: { rootDir: roots.maestro },
        pop909: { rootDir: roots.pop909 },
        slakh2100: { rootDir: roots.slakh },
      },
    }).build();

    const json = corpus.serializeReport();
    expect(json).toContain('"kind":"unified_corpus"');
    expect(corpus.report.documentCount).toBe(3);
    // Checked-in shape: examples/unified-corpus-report.example.json
  });
});
