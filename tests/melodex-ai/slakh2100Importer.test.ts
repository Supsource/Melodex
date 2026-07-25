import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { canonicalStringify, createDatasetBuilder } from '../../src/melodex-ai/dataset-builder';
import {
  createSlakh2100Importer,
  discoverSlakh2100Dataset,
  parseSlakhMetadataYaml,
  writeSyntheticSlakh2100Fixture,
  SLAKH2100_DATASET_ID,
} from '../../src/melodex-ai/importers/slakh2100';
import { createKnowledgeRuntime, MusicalRole } from '../../src/melodex-ai/knowledge';

const tempDirs: string[] = [];

function makeFixtureRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'slakh-fixture-'));
  tempDirs.push(dir);
  writeSyntheticSlakh2100Fixture({ rootDir: dir });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('Slakh2100 multi-track importer', () => {
  it('parses metadata.yaml stems', () => {
    const meta = parseSlakhMetadataYaml(`UUID: abc123
audio_dir: stems
midi_dir: MIDI
stems:
  S00:
    audio_rendered: true
    inst_class: Piano
    is_drum: false
    midi_program_name: Acoustic Grand Piano
    midi_saved: true
    program_num: 0
  S01:
    audio_rendered: true
    inst_class: Bass
    is_drum: false
    midi_program_name: Electric Bass (finger)
    midi_saved: true
    program_num: 33
`);
    expect(meta.uuid).toBe('abc123');
    expect(meta.stems).toHaveLength(2);
    expect(meta.stems[1]?.programNum).toBe(33);
  });

  it('discovers train-split Track folders', () => {
    const rootDir = makeFixtureRoot();
    const discovery = discoverSlakh2100Dataset({ rootDir });
    expect(discovery.projects.length).toBe(2);
    expect(discovery.projects[0]?.trackId).toBe('Track00001');
    expect(discovery.projects[0]?.split).toBe('train');
  });

  it('imports multi-track project end-to-end', async () => {
    const rootDir = makeFixtureRoot();
    const knowledge = createKnowledgeRuntime();
    const importer = createSlakh2100Importer({ rootDir, knowledge });
    const report = await importer.import({ limit: 2 });

    expect(report.datasetId).toBe(SLAKH2100_DATASET_ID);
    expect(report.imported.length).toBe(1);
    expect(report.skipped.length).toBe(1);
    expect(report.validationFailures).toHaveLength(0);
    expect(report.analyticsSummary?.kind).toBe('dataset');

    const doc = report.imported[0]!;
    expect(doc.provenance.source).toBe('dataset.slakh2100');
    expect(doc.tracks.length).toBe(5);
    expect(doc.clips.length).toBe(5);

    const roles = doc.tracks.map((t) => t.role);
    expect(roles).toContain(MusicalRole.Harmony);
    expect(roles).toContain(MusicalRole.Bass);
    expect(roles).toContain(MusicalRole.Lead);
    expect(roles).toContain(MusicalRole.Drums);
    expect(roles).toContain(MusicalRole.Pad);

    expect(String(doc.tracks.find((t) => t.role === MusicalRole.Bass)?.instrumentId)).toBe(
      'instrument.bass.electric_finger'
    );
    expect(String(doc.tracks.find((t) => t.role === MusicalRole.Drums)?.instrumentId)).toBe(
      'instrument.percussion.kit'
    );

    const pianoClip = doc.clips.find((c) => c.id === 'clp.s00');
    expect(pianoClip?.content.kind).toBe('midi');
    if (pianoClip?.content.kind === 'midi') {
      expect(pianoClip.content.notes.length).toBe(3);
      expect(pianoClip.content.notes[0]?.velocity).toBeGreaterThan(0);
      expect(pianoClip.content.notes[0]?.channel).toBe(0);
    }

    const ext = doc.extensions?.slakh2100 as {
      stems: Array<{ audioUri?: string; midiUri?: string }>;
      bars: { estimatedBarCount: number };
      mixUri?: string;
    };
    expect(ext.stems.length).toBeGreaterThanOrEqual(5);
    expect(ext.stems.some((s) => s.audioUri?.includes('S00'))).toBe(true);
    expect(ext.mixUri).toBeTruthy();
    expect(ext.bars.estimatedBarCount).toBeGreaterThan(0);
    expect(doc.timeline.tempoSpans.some((s) => s.startTick === 0)).toBe(true);
  });

  it('produces byte-identical documents on repeated imports', async () => {
    const rootDir = makeFixtureRoot();
    const knowledge = createKnowledgeRuntime();
    const importer = createSlakh2100Importer({ rootDir, knowledge });
    const a = await importer.import({ splits: ['train'], limit: 1 });
    const b = await importer.import({ splits: ['train'], limit: 1 });
    expect(a.imported).toHaveLength(1);
    expect(canonicalStringify(a.imported[0])).toBe(canonicalStringify(b.imported[0]));
  });

  it('feeds Dataset Builder immediately', async () => {
    const rootDir = makeFixtureRoot();
    const importer = createSlakh2100Importer({ rootDir });
    const report = await importer.import({ limit: 1 });
    const builder = createDatasetBuilder({
      datasetId: 'training.slakh.smoke',
      createdAt: '2026-01-01T00:00:00.000Z',
      packing: { mode: 'document', contextLength: 512 },
      split: { mode: 'explicit' },
    });
    for (const doc of report.imported) {
      builder.add(doc, { split: 'train', sourceDataset: 'dataset.slakh2100' });
    }
    const build = builder.build();
    expect(build.statistics.documentCount).toBe(1);
    expect(build.shards.length).toBeGreaterThan(0);
  });

  it('probes without full parse', async () => {
    const rootDir = makeFixtureRoot();
    const importer = createSlakh2100Importer({ rootDir });
    const progress = await importer.probe?.({});
    expect(progress?.phase).toBe('done');
    expect(progress?.message).toMatch(/projects=2/);
  });

  it('produces dataset analytics summary', async () => {
    const rootDir = makeFixtureRoot();
    const importer = createSlakh2100Importer({ rootDir });
    const report = await importer.import({ limit: 1 });
    expect(report.analyticsSummary?.metrics.documentCount).toBe(1);
    expect(report.analyticsSummary?.metrics.averages.tracks).toBe(5);
  });
});
