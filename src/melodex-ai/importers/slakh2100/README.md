<p align="center">
  <img src="../../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Slakh2100 Importer

Imports [Slakh2100](http://www.slakh.com/) into Melodex AI `CorpusDocument`s as
**DAW-like multi-track projects**.

No audio generation. Stem/mix audio is **metadata only** (URI references).

## Usage

```ts
import { createSlakh2100Importer } from '../../importers/slakh2100';

const importer = createSlakh2100Importer({
  rootDir: '/path/to/slakh2100',
});

const report = await importer.import({
  splits: ['train'],
  limit: 20,
});
```

## Expected layout

```
slakh2100/
  train/
    Track00001/
      metadata.yaml
      all_src.mid
      MIDI/S00.mid … SXX.mid
      stems/S00.flac …          # referenced, not decoded
      mix.flac                  # referenced, not decoded
  validation/
  test/
```

Flat `TrackXXXXX/` roots (no split dirs) are also supported (`split: unknown`).

## Mapping

| Slakh | Corpus |
|-------|--------|
| Each `MIDI/SXX.mid` | Independent editable track + MIDI clip |
| `program_num` / `is_drum` | Knowledge `instrumentId` (+ family fallback) |
| `inst_class` / program name | Track role (Bass, Drums, Lead, Pad, Harmony, …) |
| `midi_program_name` | Track display name (Piano, Kick-kit, Guitar, …) |
| Tempo / meter (`all_src.mid`) | `timeline.tempoSpans` / `meterSpans` |
| Notes, velocities, channels, timing | Note events (tick-accurate) |
| Stem / mix paths | `extensions.slakh2100.stems[].audioUri` / `mixUri` |
| Estimated bars | `extensions.slakh2100.bars` (no first-class bar schema) |
| Key signatures (if in MIDI) | `extensions.slakh2100.keySignatures` |

## Unsupported / documented

| Source | Handling |
|--------|----------|
| Stem / mix audio bytes | Not imported — URI + loudness/plugin metadata only |
| Audio rendering / synthesis | Out of scope |
| Duplicate-MIDI split variants | Use on-disk train/val/test; document Slakh-redux separately |
| Chord / section labels | Not present in Slakh metadata |

## Pipeline

Discover → build multi-track corpus → **validate → normalize → analyze** → `DatasetImportReport`.

Imported docs feed `createDatasetBuilder()` directly.

## Synthetic fixture (CI)

```ts
writeSyntheticSlakh2100Fixture({ rootDir: tmp });
await createSlakh2100Importer({ rootDir: tmp }).import({ limit: 2 });
```

Analytics example: [`examples/analytics-report.example.json`](./examples/analytics-report.example.json).
