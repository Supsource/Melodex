<p align="center">
  <img src="../../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# POP909 Importer

Imports the [POP909](https://github.com/music-x-lab/POP909-Dataset) dataset into Melodex AI `CorpusDocument`s.

POP909 is valued for **editable multi-track pop arrangements** and **chord annotations** — not audio generation.

## Usage

```ts
import { createPop909Importer } from '../../importers/pop909';

const importer = createPop909Importer({
  rootDir: '/path/to/POP909', // or parent of POP909/
});

const report = await importer.import({
  splits: ['train'],
  limit: 50,
});
// report.imported / skipped / validationFailures / analyticsSummary
```

## Expected layout

```
POP909/
  index.xlsx          # song_id, name, artist, modify_times, beats, quavers
  001/
    001.mid           # MELODY / BRIDGE / PIANO tracks
    chord_midi.txt    # start_sec end_sec symbol   (preferred)
    chord_audio.txt
    beat_midi.txt     # time_sec beat_flag [bar_flag]
    beat_audio.txt
    key_audio.txt     # start_sec end_sec key
    phrase.txt        # optional research extension
    versions/         # NOT imported
  002/
  …
```

Synthetic CI trees may use `index.csv` instead of `index.xlsx`.

## Mapping

| POP909 | Corpus |
|--------|--------|
| MIDI notes, velocities, durations, timing | clips / note events |
| Tempo map | `timeline.tempoSpans` |
| Time signature (MIDI / index beats) | `timeline.meterSpans` |
| MELODY / BRIDGE / PIANO | tracks with roles Lead / CounterMelody / Harmony |
| `chord_midi.txt` symbols | `harmony.spans` (`chordId`, `root`, `romanOrFunction`) |
| `key_audio.txt` | `harmony.spans` (`keyId` when in catalog, else `romanOrFunction`) |
| Optional phrase labels | `timeline.regions` |
| Beat grid | `extensions.pop909.beats` (no first-class beat schema) |
| Index metadata | provenance + `extensions.pop909` |

Chord / key Knowledge ids are set **only** when they resolve in the catalog (validation-safe).

## Unsupported (documented, not discarded)

| Source | Handling |
|--------|----------|
| `versions/*.mid` drafts | Skipped; noted in `extensions.pop909.notes` |
| Audio waveforms | Not in Melodex corpus (symbolic only) |
| Official phrase labels | Not in base release; import `phrase.txt` / `structure.txt` when provided |
| Beat grid | Preserved under `extensions.pop909.beats` |
| Chord qualities absent from Knowledge | Symbol kept in `romanOrFunction`; no invented `chordId` |
| Keys absent from Knowledge catalog | Symbol kept in `romanOrFunction`; `root` / `scaleId` when possible |

## Pipeline

| Step | Runtime |
|------|---------|
| Discovery | `index.xlsx`/`index.csv` + song folders |
| Parse | `@tonejs/midi` → shared `midiToCorpusDocument` + annotation enrichment |
| Validate | `createCorpusValidator` |
| Normalize | `createCorpusNormalizer` (training) |
| Analyze | `createAnalyticsRuntime` |
| Report | `DatasetImportReport` |

## Synthetic fixture (CI)

```ts
import { writeSyntheticPop909Fixture, createPop909Importer } from './index';

writeSyntheticPop909Fixture({ rootDir: tmp });
await createPop909Importer({ rootDir: tmp }).import({ limit: 2 });
```

## Dataset Builder

Imported documents are ordinary `CorpusDocument`s — pass `report.imported` into `createDatasetBuilder().add(doc)`.
