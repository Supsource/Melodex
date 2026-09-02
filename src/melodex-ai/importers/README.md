<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI Importers

Dataset → `CorpusDocument` adapters. Reference importers: **MAESTRO**, **POP909**, **Slakh2100**.

```
importers/
  shared/     MIDI→corpus, knowledge resolve, validate→normalize→analyze pipeline
  maestro/    Google MAESTRO (piano performances)
  pop909/     POP909 pop arrangements + chord/beat/key annotations
  slakh2100/  Slakh2100 multi-track DAW-like projects (+ stem metadata refs)
  (future)    giantmidi/, lakh/
```

## Pipeline (all reference importers)

1. **Discover** source files + metadata  
2. **Parse** → `CorpusDocument`  
3. **Validate** (Validation Runtime) — failures recorded; import continues  
4. **Normalize** (Normalization Runtime)  
5. **Analyze** (Analytics Runtime) — per-document + dataset summary  
6. Return **`DatasetImportReport`**

## MAESTRO

```ts
import { createMaestroImporter } from '../importers';

const importer = createMaestroImporter({ rootDir: '/data/maestro-v3.0.0' });
const report = await importer.import({ splits: ['train'], limit: 10 });
```

CI uses `writeSyntheticMaestroFixture()` — no Magenta download required.

## POP909

```ts
import { createPop909Importer } from '../importers';

const importer = createPop909Importer({ rootDir: '/data/POP909' });
const report = await importer.import({ splits: ['train'], limit: 10 });
```

CI uses `writeSyntheticPop909Fixture()`. See [`pop909/README.md`](./pop909/README.md).

## Slakh2100

```ts
import { createSlakh2100Importer } from '../importers';

const importer = createSlakh2100Importer({ rootDir: '/data/slakh2100' });
const report = await importer.import({ splits: ['train'], limit: 10 });
// One CorpusDocument per TrackXXXXX; each stem → editable track
```

CI uses `writeSyntheticSlakh2100Fixture()`. See [`slakh2100/README.md`](./slakh2100/README.md).

## Non-goals

- Tokenization / training / inference
- Downloading remote archives automatically
- Audio generation / lyric models
- Decoding stem audio (metadata URI refs only for Slakh)
