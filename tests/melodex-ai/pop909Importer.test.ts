import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { canonicalStringify } from '../../src/melodex-ai/dataset-builder';
import {
  assignPop909Split,
  createPop909Importer,
  discoverPop909Dataset,
  mapPop909ChordSymbol,
  parsePop909ChordFile,
  writeSyntheticPop909Fixture,
  POP909_DATASET_ID,
} from '../../src/melodex-ai/importers/pop909';
import { createKnowledgeRuntime, MusicalRole } from '../../src/melodex-ai/knowledge';
import { createDatasetBuilder } from '../../src/melodex-ai/dataset-builder';

const tempDirs: string[] = [];

function makeFixtureRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pop909-fixture-'));
  tempDirs.push(dir);
  writeSyntheticPop909Fixture({ rootDir: dir });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('POP909 importer', () => {
  it('discovers index.csv and song folders', async () => {
    const rootDir = makeFixtureRoot();
    const discovery = await discoverPop909Dataset({ rootDir });
    expect(discovery.rows).toHaveLength(2);
    expect(discovery.songs[0]?.songId).toBe('001');
    expect(discovery.songs[0]?.chordMidiPath).toBeTruthy();
  });

  it('maps POP909 chord symbols onto Knowledge chord ids', () => {
    const knowledge = createKnowledgeRuntime();
    const cmaj = mapPop909ChordSymbol('C:maj', knowledge);
    expect(cmaj.root).toBe(0);
    expect(String(cmaj.chordId)).toBe('chord.maj');
    expect(cmaj.isNoChord).toBe(false);

    const slash = mapPop909ChordSymbol('F#:maj7/5', knowledge);
    expect(slash.root).toBe(6);
    expect(String(slash.chordId)).toBe('chord.maj7');
    expect(slash.bassHint).toBe('5');

    expect(mapPop909ChordSymbol('N', knowledge).isNoChord).toBe(true);
  });

  it('parses chord annotation files', () => {
    const rows = parsePop909ChordFile('0.0\t0.5\tC:maj\n0.5\t1.0\tG:7\n');
    expect(rows).toHaveLength(2);
    expect(rows[1]?.symbol).toBe('G:7');
  });

  it('imports synthetic POP909 end-to-end (validate → normalize → analyze)', async () => {
    const rootDir = makeFixtureRoot();
    const knowledge = createKnowledgeRuntime();
    const importer = createPop909Importer({ rootDir, knowledge });

    const report = await importer.import({ limit: 2 });

    expect(report.datasetId).toBe(POP909_DATASET_ID);
    expect(report.imported.length).toBe(1);
    expect(report.skipped.length).toBe(1);
    expect(report.skipped[0]?.reason).toBe('midi_file_missing');
    expect(report.validationFailures).toHaveLength(0);
    expect(report.normalizationSummaries.length).toBe(1);
    expect(report.analyticsSummary?.kind).toBe('dataset');
    expect(report.documentAnalytics?.length).toBe(1);

    const doc = report.imported[0]!;
    expect(doc.provenance.source).toBe('dataset.pop909');
    expect(doc.provenance.sourceItemId).toBe('001');
    expect(doc.tracks).toHaveLength(3);
    expect(doc.tracks.map((t) => t.role)).toEqual([
      MusicalRole.Lead,
      MusicalRole.CounterMelody,
      MusicalRole.Harmony,
    ]);

    expect(doc.harmony.spans.length).toBeGreaterThanOrEqual(4);
    const chordSpans = doc.harmony.spans.filter((s) => s.chordId);
    expect(chordSpans.length).toBeGreaterThanOrEqual(4);
    expect(doc.timeline.regions.map((r) => r.kind)).toEqual(['verse', 'chorus']);
    expect(doc.extensions?.pop909).toBeTruthy();

    const beats = (doc.extensions as { pop909: { beats: unknown[] } }).pop909.beats;
    expect(beats.length).toBe(4);
  });

  it('produces byte-identical CorpusDocuments on repeated imports', async () => {
    const rootDir = makeFixtureRoot();
    const knowledge = createKnowledgeRuntime();
    const importer = createPop909Importer({ rootDir, knowledge });

    const a = await importer.import({ limit: 1 });
    const b = await importer.import({ limit: 1 });
    expect(a.imported).toHaveLength(1);
    expect(canonicalStringify(a.imported[0])).toBe(canonicalStringify(b.imported[0]));
  });

  it('feeds Dataset Builder immediately', async () => {
    const rootDir = makeFixtureRoot();
    const importer = createPop909Importer({ rootDir });
    const report = await importer.import({ limit: 1 });

    const builder = createDatasetBuilder({
      datasetId: 'training.pop909.smoke',
      createdAt: '2026-01-01T00:00:00.000Z',
      packing: { mode: 'document', contextLength: 256 },
      split: { mode: 'explicit' },
    });
    for (const doc of report.imported) {
      builder.add(doc, { split: 'train', sourceDataset: 'dataset.pop909' });
    }
    const build = builder.build();
    expect(build.statistics.documentCount).toBe(1);
    expect(build.shards.length).toBeGreaterThan(0);
  });

  it('assigns deterministic splits', () => {
    expect(assignPop909Split('001')).toBe(assignPop909Split('001'));
    const splits = new Set(
      ['001', '002', '010', '100', '500', '909'].map(assignPop909Split)
    );
    expect(splits.size).toBeGreaterThan(0);
  });

  it('probes without full parse', async () => {
    const rootDir = makeFixtureRoot();
    const importer = createPop909Importer({ rootDir });
    const progress = await importer.probe?.({});
    expect(progress?.phase).toBe('done');
    expect(progress?.message).toMatch(/songs=2/);
  });

  it('produces a dataset analytics summary', async () => {
    const rootDir = makeFixtureRoot();
    const importer = createPop909Importer({ rootDir });
    const report = await importer.import({ limit: 1 });
    expect(report.analyticsSummary?.kind).toBe('dataset');
    expect(report.analyticsSummary?.metrics.documentCount).toBe(1);
    // Checked-in shape reference: examples/analytics-report.example.json
  });
});
