<p align="center">
  <img src="../../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# MAESTRO Reference Importer

Imports the [Google MAESTRO](https://magenta.withgoogle.com/datasets/maestro) dataset into Melodex AI `CorpusDocument`s.

## Usage

```ts
import { createMaestroImporter } from '../../importers/maestro';

const importer = createMaestroImporter({
  rootDir: '/path/to/maestro-v3.0.0',
});

const report = await importer.import({
  splits: ['train'],
  limit: 50,
});
```

Expected root layout:

```
maestro-v3.0.0/
  maestro-v3.0.0.csv
  2018/...midi
  2017/...
```

## What it does

| Step | Runtime |
|------|---------|
| Discovery | Official metadata CSV + MIDI path resolve |
| Parse | `@tonejs/midi` → shared `midiToCorpusDocument` |
| Knowledge | GM program → catalog instrument ids (piano fallback) |
| Validate | `createCorpusValidator` (continue on failure) |
| Normalize | `createCorpusNormalizer` (training profile) |
| Analyze | `createAnalyticsRuntime` |
| Report | `DatasetImportReport` |

## Synthetic fixture (CI)

```ts
import { writeSyntheticMaestroFixture, createMaestroImporter } from './index';

writeSyntheticMaestroFixture({ rootDir: tmp });
await createMaestroImporter({ rootDir: tmp }).import({ limit: 2 });
```
