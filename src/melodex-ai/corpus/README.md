<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Canonical Corpus Schema

The **canonical internal language** spoken by every Melodex AI component: datasets, tokenizers, trainers, inference engines, and AI editors.

A corpus document represents a **full DAW-style project** in clip-centric form—not a raw MIDI file and not the Studio `MusicProject` type. Musical knowledge (instruments, genres, moods, chord types, roles) is referenced by **Knowledge Layer canonical IDs** and never duplicated here.

**Schema version:** `1.0.0` (`CORPUS_SCHEMA_VERSION`)

## Principles

1. **Clip-based** — Notes and clip-scoped controllers live only inside clips. There is no project-level note stream.
2. **Knowledge by ID** — Use `InstrumentId`, `MusicalRole`, `ChordId`, `GenreId`, … from `melodex-ai/knowledge`. Do not embed ontology definitions.
3. **DAW project, not MIDI dump** — Timeline, tracks, clips, harmony, automation, metadata, provenance, and edit relationships are first-class.
4. **Flat clip registry** — `CorpusDocument.clips` is addressable by `ClipId` for AI edit ops; each clip still places onto a `trackId`.
5. **Musical time** — Ticks + document `ppq`; tempo/meter as timeline spans.
6. **Schema evolution** — Pin `corpusSchemaVersion` + `knowledgeSchemaVersion`; migrate via future `CorpusMigration` implementations.
7. **Independence** — No imports from Studio DAW (`MusicProject`, `src/common/types`). Adapters come later.

## Document shape

```
CorpusDocument
  schema          CorpusSchemaMeta
  metadata        title, genre/mood IDs, tags
  provenance      dataset lineage / license
  timeline        ppq, tempo, meter, arrangement regions
  tracks[]        role + instrumentId + mix snapshot
  clips[]         placement + ClipContent (midi | audio | hybrid | empty)
  harmony         key/scale/chord spans (Knowledge IDs)
  automation[]    lanes targeting tracks/clips/params
  relationships[] corpus edit/structure edges (not KnowledgeGraph)
  extensions?     non-canonical forward-compat bag
```

## Canonical ID forms (corpus-scoped)

| Entity | Prefix example |
|--------|----------------|
| Document | `doc.…` |
| Track | `trk.…` |
| Clip | `clp.…` |
| Region | `rgn.…` |
| Harmony span | `hrm.…` |
| Automation lane | `aut.…` |

Knowledge IDs remain knowledge-owned (`instrument.piano.grand`, `role.harmony`, `chord.maj7`, …).

## Corpus relationships vs Knowledge Graph

| Layer | Owns |
|-------|------|
| `knowledge/` | Instrument↔genre affinities, technique support, mood↔harmony ontology |
| `corpus/` | Clip lineage, motif continuation, track doubling, region membership |

## Extending the schema

- **Minor:** additive optional fields, new `CorpusEdgeKind` values, new clip content variants.
- **Major:** renaming/removing required fields, changing tick semantics, breaking edge endpoint maps.
- Experimental fields belong in `extensions` until promoted into a versioned interface.

## Non-goals

- Importers, serializers, tokenizers, trainers, inference runtimes
- Wiring into Electron Studio or song pipeline
- Knowledge catalog data or duplicated genre/mood vectors
- Global note streams or Studio `TrackType` enums

## Related

- [Knowledge Layer](../knowledge/README.md) — ontology + knowledge graph
- Package overview — [../README.md](../README.md)
