<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI Training Dataset Builder

Bridges the **tokenizer** and future model training.

```
CorpusDocument[]  →  tokenize  →  pack  →  split  →  shard  →  manifests
```

**Does not** implement training or inference.

**Schema version:** `1.0.0` (`DATASET_BUILDER_SCHEMA_VERSION`)

## Quick start

```ts
import { createDatasetBuilder } from '../dataset-builder';

const builder = createDatasetBuilder({
  datasetId: 'training.synthetic.v1',
  createdAt: '2026-01-01T00:00:00.000Z', // fixed for reproducibility
  shardSizeSequences: 8,
  packing: { mode: 'fixed', contextLength: 128, insertEos: true },
  split: { mode: 'metadata' }, // or 'ratios' / 'explicit'
});

builder.add(docA, { split: 'train', sourceDataset: 'dataset.maestro' });
builder.add(docB, { split: 'validation' });

const dataset = builder.build();
dataset.manifest;
dataset.vocabularyManifest;
dataset.shards;
dataset.serialize(); // byte-identical for identical inputs
```

## Outputs

| Artifact | Contents |
|----------|----------|
| `manifest` | dataset id, versions, packing, splits, shard ids, statistics |
| `vocabularyManifest` | pad/eos/unk, ranges, type id map |
| `shards` | deterministic packed token sequences per split |
| `statistics` | counts per split, mean valid tokens, doc length range |

## Packing modes

- `document` — one padded/truncated sequence per document
- `fixed` — non-overlapping windows of `contextLength`
- `sliding` — overlapping windows with `stride`

## Splits

- `metadata` / `explicit` — use MAESTRO (or other) split labels via `add(..., { split })`
- `ratios` — deterministic hash of document id into train/val/test buckets

## Reproducibility

Identical documents + identical builder options (including **fixed** `createdAt`)
→ byte-identical `serialize()` output.

## Non-goals

- Model training / inference
- Downloading datasets
- GPU data loaders
