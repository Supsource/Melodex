import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  createMaestroImporter,
  discoverMaestroDataset,
  filterMaestroRows,
  writeSyntheticMaestroFixture,
  MAESTRO_DATASET_ID,
} from '../../src/melodex-ai/importers/maestro';
import { createKnowledgeRuntime } from '../../src/melodex-ai/knowledge';

const tempDirs: string[] = [];

function makeFixtureRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'maestro-fixture-'));
  tempDirs.push(dir);
  writeSyntheticMaestroFixture({ rootDir: dir });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('MAESTRO reference importer', () => {
  it('discovers metadata CSV and resolves MIDI paths', () => {
    const rootDir = makeFixtureRoot();
    const discovery = discoverMaestroDataset({ rootDir });
    expect(discovery.rows).toHaveLength(2);
    expect(discovery.datasetVersion).toBe('3.0.0');
    expect(discovery.rows[0]?.midiFilename).toBe('2018/synthetic-piano.midi');
    expect(discovery.rows[0]?.split).toBe('train');

    const filtered = filterMaestroRows(discovery.rows, {
      splits: ['train'],
      limit: 10,
    });
    expect(filtered).toHaveLength(1);
  });

  it('imports synthetic MIDI end-to-end (validate → normalize → analyze)', async () => {
    const rootDir = makeFixtureRoot();
    const knowledge = createKnowledgeRuntime();
    const importer = createMaestroImporter({ rootDir, knowledge });

    const report = await importer.import({ limit: 2 });

    expect(report.datasetId).toBe(MAESTRO_DATASET_ID);
    expect(report.imported.length).toBe(1);
    expect(report.skipped.length).toBe(1);
    expect(report.skipped[0]?.reason).toBe('midi_file_missing');
    expect(report.validationFailures).toHaveLength(0);
    expect(report.normalizationSummaries.length).toBe(1);
    expect(report.analyticsSummary?.kind).toBe('dataset');
    expect(report.documentAnalytics?.length).toBe(1);
    expect(report.elapsedMs).toBeGreaterThanOrEqual(0);

    const doc = report.imported[0]!;
    expect(doc.metadata.title).toContain('Prelude');
    expect(doc.provenance.source).toBe('dataset.maestro');
    expect(doc.tracks.length).toBeGreaterThanOrEqual(1);
    expect(doc.clips.some((c) => c.kind === 'midi')).toBe(true);

    const midiClip = doc.clips.find((c) => c.kind === 'midi');
    expect(midiClip?.content.kind).toBe('midi');
    if (midiClip?.content.kind === 'midi') {
      expect(midiClip.content.notes.length).toBe(3);
    }

    // Knowledge-resolved piano (from catalog, not hardcoded definition)
    expect(String(doc.tracks[0]?.instrumentId)).toBe('instrument.piano.grand');
    expect(doc.timeline.tempoSpans.some((s) => s.startTick === 0)).toBe(true);
  });

  it('respects split filters', async () => {
    const rootDir = makeFixtureRoot();
    const importer = createMaestroImporter({ rootDir });
    const train = await importer.import({ splits: ['train'] });
    expect(train.imported.length).toBe(1);
    expect(train.skipped.length).toBe(0);

    const test = await importer.import({ splits: ['test'] });
    expect(test.imported.length).toBe(0);
    expect(test.skipped.some((s) => s.reason === 'midi_file_missing')).toBe(true);
  });

  it('probes without full parse', async () => {
    const rootDir = makeFixtureRoot();
    const importer = createMaestroImporter({ rootDir });
    const progress = await importer.probe?.({});
    expect(progress?.phase).toBe('done');
    expect(progress?.message).toMatch(/rows=2/);
  });
});
