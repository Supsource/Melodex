# Melodex AI Dataset Registry

Declarative registry for **every dataset** Melodex AI supports—public or proprietary.

**Schema version:** `1.0.0` (`DATASET_REGISTRY_SCHEMA_VERSION`)

Architecture only: manifests, capabilities, registry contracts, importer interfaces,
and extension points. **No importers, downloads, or runtime registry implementations.**

## Role in the stack

```
DatasetManifest  →  DatasetImporter (future)  →  CorpusDocument
                                              →  validate → normalize → train / infer
```

Datasets describe **source material**. Melodex’s canonical language remains `CorpusDocument`.

## Layout

```
datasets/
  schema/         DATASET_REGISTRY_SCHEMA_VERSION
  primitives/     DatasetId
  capabilities/   DatasetCapabilities + catalog
  manifest/       DatasetManifest, downloads, license, citation
  metadata/       splits, sample counts, duration, instrument count
  registry/       DatasetRegistry, query, version compatibility
  importer/       DatasetImporter contract (unimplemented)
  extension/      third-party registration host
```

## DatasetManifest

Each dataset declares:

| Field | Purpose |
|-------|---------|
| `id` | Immutable id (`dataset.lakh_midi`) |
| `displayName` / `version` / `description` | Human + release metadata |
| `authors` / `license` / `citation` | Credit & legal |
| `sourceUrl` / `homepage` | Discovery |
| `downloads[]` | URLs + optional checksums |
| `expectedFormat` | Pre-Melodex wire format |
| `capabilities` | MIDI, audio, chords, … |
| `schema` | Corpus + knowledge + registry pins |
| `checksumSupport` | Whether integrity verification is expected |
| `defaultNormalizationProfile` | `training` \| `inference` \| `editing` \| `dataset.*` |
| `metadata` | Splits, counts, duration, instrument count |

## DatasetCapabilities

Boolean (and optional) flags: MIDI, Audio, Chords, Sections, Lyrics, Tempo, Multi-track,
Instrument / Genre / Mood labels, plus optional key / meter / alignment.

## DatasetRegistry

- `register` / `unregister` / `get` / `list` / `query` / `has`
- `listVersions` / `checkCompatibility` against host schema pins

Designed for **dozens** of datasets without changing core contracts.

## Importer contract (no implementation)

`DatasetImporter` must expose `datasetId`, `supportedManifestVersions`, `getManifest()`,
and `import()` → `DatasetImportResult` (corpus documents + optional validate/normalize summaries).

## Third-party extensions

```ts
host.registerExtension({ manifest, importer? });
```

Use stable ids: `dataset.<org>.<name>`.

## Non-goals

- Actual download / parse / import code
- Shipping concrete public dataset manifests as data (catalogs come later)
- Tokenizers, trainers, or Studio DAW wiring

## Related

- [Corpus](../corpus/README.md)
- [Validation](../validation/README.md)
- [Normalization](../normalization/README.md)
- [Knowledge](../knowledge/README.md)
