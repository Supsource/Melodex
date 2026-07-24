# Melodex AI Importers

Dataset → `CorpusDocument` adapters. **MAESTRO** is the reference end-to-end importer.

```
importers/
  shared/     MIDI→corpus, knowledge resolve, validate→normalize→analyze pipeline
  maestro/    Google MAESTRO reference implementation
  (future)    pop909/, slakh2100/, giantmidi/, lakh/
```

## Pipeline (all reference importers)

1. **Discover** source files + metadata  
2. **Parse** → `CorpusDocument` (MIDI via `@tonejs/midi` + shared converter)  
3. **Validate** (Validation Runtime) — failures recorded; import continues  
4. **Normalize** (Normalization Runtime)  
5. **Analyze** (Analytics Runtime) — per-document + dataset summary  
6. Return **`DatasetImportReport`**

## MAESTRO

```ts
import { createMaestroImporter } from '../importers';

const importer = createMaestroImporter({ rootDir: '/data/maestro-v3.0.0' });
const report = await importer.import({ splits: ['train'], limit: 10 });
// report.imported / skipped / validationFailures / analyticsSummary / elapsedMs
```

CI uses `writeSyntheticMaestroFixture()` — no Magenta download required.

## Non-goals

- Tokenization / training / inference
- Downloading Magenta archives automatically
