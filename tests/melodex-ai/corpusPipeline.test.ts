import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  SMOKE_THRESHOLDS,
  contentFingerprint,
  corpusDocumentToMidiBytes,
  runRealCorpusPipeline,
  validateCorpusDocuments,
} from '../../src/melodex-ai/corpus-pipeline';
import { writeSyntheticMaestroFixture } from '../../src/melodex-ai/importers/maestro';
import { writeSyntheticPop909Fixture } from '../../src/melodex-ai/importers/pop909';
import { writeSyntheticSlakh2100Fixture } from '../../src/melodex-ai/importers/slakh2100';

const tempDirs: string[] = [];

function makeRoots() {
  const maestro = mkdtempSync(join(tmpdir(), 'cp-maestro-'));
  const pop909 = mkdtempSync(join(tmpdir(), 'cp-pop909-'));
  const slakh = mkdtempSync(join(tmpdir(), 'cp-slakh-'));
  const out = mkdtempSync(join(tmpdir(), 'cp-out-'));
  tempDirs.push(maestro, pop909, slakh, out);
  writeSyntheticMaestroFixture({ rootDir: maestro });
  writeSyntheticPop909Fixture({ rootDir: pop909 });
  writeSyntheticSlakh2100Fixture({ rootDir: slakh });
  return { maestro, pop909, slakh, out };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) rmSync(d, { recursive: true, force: true });
  }
});

describe('Real Music Corpus Pipeline', () => {
  const createdAt = '2026-07-25T00:00:00.000Z';

  it('imports fixtures → CorpusDocuments → validates → MIDI previews', async () => {
    const roots = makeRoots();
    const result = await runRealCorpusPipeline({
      corpusId: 'corpus.pipeline.smoke',
      createdAt,
      outDir: roots.out,
      sources: {
        maestro: { rootDir: roots.maestro, limit: 2 },
        pop909: { rootDir: roots.pop909, limit: 2 },
        slakh2100: { rootDir: roots.slakh, limit: 2 },
      },
      thresholds: SMOKE_THRESHOLDS,
      previewCount: 3,
    });

    expect(result.documents.length).toBeGreaterThanOrEqual(3);
    expect(result.validation.passed).toBe(true);
    expect(result.validation.uniqueSongs).toBe(result.documents.length);
    expect(result.validation.duplicates.idCollisionCount).toBe(0);
    expect(result.validation.duplicates.idContentConflicts).toHaveLength(0);

    const ids = new Set(result.documents.map((d) => String(d.id)));
    expect(ids.size).toBe(result.documents.length);

    // Deterministic IDs by source
    expect([...ids].some((id) => id.startsWith('doc.pop909.'))).toBe(true);
    expect([...ids].some((id) => id.startsWith('doc.maestro.'))).toBe(true);
    expect([...ids].some((id) => id.startsWith('doc.slakh2100.'))).toBe(true);

    expect(existsSync(result.write.manifestPath)).toBe(true);
    expect(existsSync(result.reportPath)).toBe(true);
    expect(existsSync(result.validationPath)).toBe(true);
    expect(result.previews.midiPaths.length).toBeGreaterThan(0);
    for (const mid of result.previews.midiPaths) {
      expect(existsSync(mid)).toBe(true);
      const bytes = readFileSync(mid);
      expect(bytes.length).toBeGreaterThan(20);
      expect(bytes[0]).toBe(0x4d); // 'M' of MThd
    }

    // Fingerprints stable
    for (const doc of result.documents) {
      expect(contentFingerprint(doc)).toBe(contentFingerprint(doc));
      const midi = corpusDocumentToMidiBytes(doc);
      expect(midi.byteLength).toBeGreaterThan(20);
    }

    // Preserve tempo / tracks / notes
    for (const doc of result.documents) {
      expect(doc.timeline.tempoSpans.length).toBeGreaterThan(0);
      expect(doc.timeline.meterSpans.length).toBeGreaterThan(0);
      expect(doc.tracks.length).toBeGreaterThan(0);
      expect(doc.clips.some((c) => c.content.kind === 'midi')).toBe(true);
      expect(doc.tracks.every((t) => Boolean(t.role))).toBe(true);
    }
  });

  it('fails production thresholds on tiny smoke corpus', async () => {
    const roots = makeRoots();
    const result = await runRealCorpusPipeline({
      corpusId: 'corpus.pipeline.failgate',
      createdAt,
      outDir: roots.out,
      sources: {
        pop909: { rootDir: roots.pop909, limit: 1 },
      },
      // production defaults → too few songs
      previewCount: 1,
    });

    expect(result.validation.passed).toBe(false);
    expect(result.validation.failures.some((f) => f.startsWith('too_few_songs'))).toBe(
      true
    );

    const revalidated = validateCorpusDocuments({
      corpusId: 'corpus.pipeline.failgate',
      createdAt,
      documents: result.documents,
      thresholds: SMOKE_THRESHOLDS,
    });
    expect(revalidated.passed).toBe(true);
  });
});
