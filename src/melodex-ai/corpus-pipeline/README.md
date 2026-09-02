<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Real Music Corpus Pipeline

Production path from **real MIDI datasets** → validated `CorpusDocument` trees
on disk → listening previews. **Does not train.**

Densify / train only after `report/validation.json` has `"passed": true`.

## Datasets

| Source | Document ID pattern | Notes |
|--------|---------------------|--------|
| POP909 | `doc.pop909.{songId}` | Melody / piano / bridge roles + phrase sections when annotated |
| MAESTRO | `doc.maestro.{midi_filename}` | Solo piano; classical genre |
| Slakh2100 | `doc.slakh2100.{trackId}` | Multitrack stems |

IDs are deterministic per song. Different music must never share an ID
(validator fails on ID↔content conflicts).

## CLI

```bash
# Smoke (synthetic fixtures — structural gate only)
npm run corpus:build -- --smoke --out training/outputs/corpus/smoke

# Real data (download datasets locally first)
npm run corpus:build -- \
  --pop909 /data/POP909 \
  --maestro /data/maestro-v3.0.0 \
  --slakh /data/slakh2100 \
  --out training/outputs/corpus/real \
  --corpus-id corpus.unified.v1 \
  --created-at 2026-07-25T00:00:00.000Z \
  --preview-count 30

# Re-validate an existing corpus tree
npm run corpus:validate -- --corpus-dir training/outputs/corpus/real
```

### Dataset download pointers

- **POP909**: https://github.com/music-x-lab/POP909-Dataset  
  Expect `index.xlsx` (or CSV) + numbered song folders with MIDI + annotations.
- **MAESTRO**: https://magenta.tensorflow.org/datasets/maestro  
  Expect `maestro-v3.0.0.json` (or CSV) + MIDI tree.
- **Slakh2100**: http://www.slakh.com/  
  Expect Track* folders with `metadata.yaml` + MIDI.

Place roots anywhere and pass `--pop909` / `--maestro` / `--slakh`.

## Outputs

```
out/
  documents/doc.*.json     # one CorpusDocument per song
  manifest.json            # deterministic index + content hashes
  unified-report.json      # importer merge analytics
  previews/*.mid           # decoded listening samples
  previews/index.json
  report/REPORT.md
  report/validation.json   # gate: passed true|false
```

## Preserved fields

Tempo, time signature, tracks, bars (derived), note timing, velocities,
sections (when annotated), instrument roles.

## Programmatic use

```ts
import { runRealCorpusPipeline } from '../corpus-pipeline';

const result = await runRealCorpusPipeline({
  corpusId: 'corpus.unified.v1',
  createdAt: '2026-07-25T00:00:00.000Z',
  outDir: 'training/outputs/corpus/real',
  sources: {
    pop909: { rootDir: '/data/POP909' },
    maestro: { rootDir: '/data/maestro-v3.0.0', limit: 100 },
  },
});

if (!result.validation.passed) {
  throw new Error(result.validation.failures.join(', '));
}
```
