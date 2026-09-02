<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Music Knowledge Layer

Standalone musical ontology for Melodex AI.

This module is the **single source of truth** for musical knowledge consumed by future AI models, directors, tokenizers, and datasets. It defines strongly typed entities and a queryable relationship graph—without depending on the DAW, MIDI generator, `MusicProject`, or legacy GM/mood catalogs.

**Schema version:** `2.0.0`

## Design principles

1. **Independence** — only TypeScript types, enums, and interfaces; no imports from DAW or project code.
2. **Entities describe themselves; the graph owns relationships** — no cross-entity ID arrays on definitions.
3. **Continuous attributes + discrete labels** — moods and genres carry branded `[0,1]` dimensions; names are display only.
4. **Open technique hierarchy** — articulations, performance, expression, and production techniques share one `TechniqueDefinition` model.
5. **One role identity** — `MusicalRole` values are canonical IDs (`role.harmony`); there is no separate `RoleId`.
6. **Endpoint-typed edges** — `KnowledgeEdge<K>` constrains `from`/`to` by kind at compile time.
7. **Immutable canonical IDs** — never derived from display names (e.g. `instrument.piano.grand`, `genre.lofi`).
8. **Schema versioning** — `KNOWLEDGE_SCHEMA_VERSION` lets packs and models pin compatibility.
9. **Composable runtime catalogs** — `InMemoryKnowledgeRegistry` resolves IDs from merged packs (`catalog.gm-basic`, `catalog.theory-core`, …).
10. **Graph contracts** — `KnowledgeGraph` defines relationship queries; graph runtime is a later milestone.

## Canonical ID forms

| Entity | Example ID |
|--------|------------|
| Instrument | `instrument.piano.grand` |
| Genre | `genre.lofi` |
| Technique | `technique.guitar.palm_mute`, `technique.articulation.staccato` |
| Role | `role.harmony` (`MusicalRole`) |
| Mood | `mood.tense` |
| Chord / Scale / Interval / Key / TimeSig | `chord.maj7`, `scale.dorian`, … |

IDs are opaque branded strings. Display `name` fields are never used as identity.

## Package layout

```
knowledge/
  schema/          Schema version metadata
  primitives/      Branded IDs, ranges, NormalizedAttribute, affinity scores
  instruments/     InstrumentDefinition, families
  roles/           MusicalRole + RoleDefinition
  techniques/      Unified TechniqueDefinition hierarchy
  theory/          Chord, scale, interval, key, time signature
  genres/          GenreDefinition as musical characteristics
  moods/           MoodDefinition as attribute vectors
  relationships/   Edge kinds, typed KnowledgeEdge, KnowledgeGraph
  catalog/         Composable KnowledgeCatalogPacks + merge/load
  runtime/         InMemoryKnowledgeRegistry + createKnowledgeRuntime
```

## Knowledge runtime (Milestone 1)

```ts
import { createKnowledgeRuntime, asInstrumentId } from '…/knowledge';

const knowledge = createKnowledgeRuntime();
knowledge.getInstrument(asInstrumentId('instrument.piano.grand'));
knowledge.getRole(/* MusicalRole.Lead */);
```

Startup loads `CORE_STARTUP_CATALOG_PACKS` (roles, theory, gm-basic, techniques, moods, genres).
Extend with `additionalPacks` or `registry.withCatalogs([...])`. Packs merge by entity id; default conflict policy is `throw` (or `override` when extending).

## Relationships (graph only)

| Edge kind | From → To |
|-----------|-----------|
| `instrument_suitable_for_genre` | Instrument → Genre |
| `instrument_supports_role` | Instrument → Role |
| `instrument_supports_technique` | Instrument → Technique |
| `genre_commonly_uses_technique` | Genre → Technique |
| `mood_associated_with_harmony` | Mood → Chord \| Scale |
| `genre_evokes_mood` | Genre → Mood |
| `role_favors_technique` | Role → Technique |
| `instrument_family_shares_technique` | Family → Technique |

Construct edges with `defineKnowledgeEdge(...)` so endpoint mismatches fail at compile time.

## Techniques (unified)

Articulations are not a separate entity type. Use `TechniqueDefinition` with
`category: 'articulation' | 'performance' | 'expression' | 'production' | …`.

## Extending the ontology

### Add a technique

1. Choose a stable canonical ID (`technique.guitar.bend`).
2. Register a `TechniqueDefinition` with a `TechniqueCategory`.
3. Add graph edges (`instrument_supports_technique`, optionally genre/role/family) with affinity weights.

### Add a genre

1. Assign a stable `GenreId` (`genre.lofi`).
2. Fill musical characteristics only (tempo, feel, harmony, density, groove, swing, dynamics).
3. Link instruments, techniques, and moods via graph edges—not fields on the genre.

### Add a mood

1. Define the `MoodAttributeVector` with branded `NormalizedAttribute` values.
2. Associate harmony via `mood_associated_with_harmony` edges.

## Independence boundary

```
melodex-ai/knowledge  ←── future models / datasets / adapters
         ✗ must not import DAW, MusicProject, core-music, MIDI services
         ✗ must not import legacy common/instruments or music/moodEngine
```

## Non-goals (this layer)

- Full 128-program GM dump (use composable packs such as `catalog.gm-basic` + future packs)
- Knowledge **graph** edge runtime (contracts exist; runtime is a later milestone)
- MIDI parsers, tokenizers, embeddings, validation/normalization runtimes, or importers
- Wiring into the project composer, song pipeline, or UI
