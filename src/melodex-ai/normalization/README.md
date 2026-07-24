# Melodex AI Normalization Layer

Transforms a **valid** `CorpusDocument` into a **consistent** canonical corpus.

| Layer | Responsibility |
|-------|----------------|
| Validation | Correctness |
| **Normalization** | Consistency |

**Schema version:** `1.0.0` (`NORMALIZATION_SCHEMA_VERSION`)

Architecture only—no runtime rule bodies, importers, tokenizers, or AI.

## Hard rules

1. **Never invent musical content** — no new notes, clips, harmony spans, or automation points.
2. **Only standardize or fill documented defaults** — IDs, ordering, aliases, empty metadata fields listed in the active profile.
3. **Idempotent** — `normalize(normalize(doc))` applies no further transforms under the same profile/defaults/knowledge.
4. **Validate first** — consumers should run the Validation Layer before normalization.

See `NORMALIZATION_CONTENT_POLICY` and `IdempotentNormalizationContract`.

## Layout

```
normalization/
  schema/      NORMALIZATION_SCHEMA_VERSION
  result/      NormalizationResult
  transform/   NormalizationTransform + log
  context/     NormalizationContext + documented defaults
  profile/     training | inference | editing | dataset.*
  rules/       NormalizationRule + CORE_NORMALIZATION_RULE_CATALOG
  pipeline/    NormalizationPipeline + CorpusNormalizer
  registry/    CustomNormalizationRegistry
  policy/      content + idempotency contracts
```

## NormalizationResult

```ts
interface NormalizationResult {
  normalized: CorpusDocument;
  appliedTransforms: NormalizationTransformLog; // ruleId, path, before, after, reason
  warnings: ValidationError[];
  idempotent?: boolean;
}
```

## Transformation log

Every change records:

- `ruleId`
- `path` (JSON Pointer)
- `before` / `after`
- `reason`

Empty log ⇒ document was already canonical (idempotent no-op).

## Core rules (descriptors)

- Canonical section names
- Instrument ID mapping / role mapping
- Default mood / genre assignment (documented defaults only)
- Tempo normalization
- Track / clip ordering
- Note sorting
- Missing metadata defaults

## Profiles

| Profile | Intent |
|---------|--------|
| `training` | Full deterministic canonicalization + documented defaults |
| `inference` | Minimal stable shaping |
| `editing` | Light canonicalization; few metadata defaults |
| `dataset.*` | Custom dataset profiles via extension host |

## Pipeline & extensions

`NormalizationPipeline` composes rules with `withRule` / `withoutRule` / `withProfile`.

AI modules register via `CustomNormalizationRegistry` (`custom.<module>.<name>`).

## Non-goals

- Runtime implementations
- Content generation / AI composition
- Validation (see `validation/`)
- Studio DAW adapters

## Related

- [Validation](../validation/README.md)
- [Corpus](../corpus/README.md)
- [Knowledge](../knowledge/README.md)
