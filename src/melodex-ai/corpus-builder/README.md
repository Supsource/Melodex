<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Unified Music Corpus Builder

Merges **MAESTRO**, **POP909**, and **Slakh2100** into one canonical Melodex AI
corpus — the single source of truth for future training.

Every imported project is a validated + normalized `CorpusDocument` with
preserved provenance.

## Usage

```ts
import { createUnifiedCorpusBuilder } from '../corpus-builder';

const builder = createUnifiedCorpusBuilder({
  corpusId: 'corpus.unified.v1',
  createdAt: '2026-01-01T00:00:00.000Z',
  sources: {
    maestro: { rootDir: '/data/maestro-v3.0.0', importOptions: { limit: 100 } },
    pop909: { rootDir: '/data/POP909', importOptions: { limit: 100 } },
    slakh2100: { rootDir: '/data/slakh2100', importOptions: { limit: 100 } },
  },
});

const corpus = await builder.build();

corpus.documents;           // CorpusDocument[]
corpus.report;              // UnifiedCorpusReport
corpus.serializeReport();   // deterministic JSON
const training = corpus.toDatasetBuild(); // Dataset Builder shards + manifests
```

Omit any source key to skip that dataset.

## Provenance (preserved)

Each document retains:

| Field | Example |
|-------|---------|
| `provenance.source` | `dataset.maestro` / `dataset.pop909` / `dataset.slakh2100` |
| `provenance.sourceItemId` | MIDI path / song id / Track id |
| `provenance.license` | SPDX / research label |
| `provenance.attribution` | composer / artist when available |
| `transformHistory` | importer steps + `unified.corpus.merge` |

Report `provenanceIndex` flattens dataset / source / sourceItemId / license / composer / split.

## Reports

`UnifiedCorpusReport` includes:

- dataset distribution
- instruments
- tempos (BPM summary)
- keys
- time signatures
- note counts
- average project length (ticks)
- average tracks
- totals + nested Melodex `datasetAnalytics`

Example: [`examples/unified-corpus-report.example.json`](./examples/unified-corpus-report.example.json).

## Pipeline

1. Import each configured source (`createMaestroImporter` / `createPop909Importer` / `createSlakh2100Importer`)
2. Each importer already runs **validate → normalize → analyze**
3. Stamp unified merge provenance (deterministic)
4. Sort / dedupe by document id
5. Build unified report
6. Optional: `toDatasetBuild()` → training shards

For the **disk export + corpus gate + listening previews** path, use
[`../corpus-pipeline/`](../corpus-pipeline/) (`npm run corpus:build`).
Do not densify or train until that validator passes.

## Non-goals

- Training / inference
- Re-parsing MIDI (delegates to importers)
- Audio generation
