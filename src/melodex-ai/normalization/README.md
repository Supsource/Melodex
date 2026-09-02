<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI Normalization Layer

Transforms a **valid** `CorpusDocument` into a **consistent** canonical corpus.

| Layer | Responsibility |
|-------|----------------|
| Validation | Correctness |
| **Normalization** | Consistency |

**Schema version:** `1.0.0` (`NORMALIZATION_SCHEMA_VERSION`)

## Runtime (Milestone 3)

```ts
import { createKnowledgeRuntime } from '../knowledge';
import { createCorpusNormalizer, NormalizationProfileId } from '../normalization';

const knowledge = createKnowledgeRuntime();
const normalizer = createCorpusNormalizer({
  knowledge,
  profileId: NormalizationProfileId.Training,
  defaults: { defaultBpm: 120, moodIds: [...] }, // documented defaults only
});
const { normalized, appliedTransforms, warnings } = normalizer.normalize({
  document, // must already be valid
  knowledge,
  profileId: NormalizationProfileId.Training,
});
// Second pass → appliedTransforms.transforms.length === 0 (idempotent)
```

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
  pipeline/    NormalizationPipeline + CorpusNormalizer (contracts)
  registry/    CustomNormalizationRegistry
  policy/      content + idempotency contracts
  runtime/     createCorpusNormalizer + core rule implementations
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

- Inventing notes, clips, harmony, or automation
- Importers / MIDI / tokenizers / trainers
- Validation (see `validation/`)
- Studio DAW adapters

## Related

- [Validation](../validation/README.md)
- [Corpus](../corpus/README.md)
- [Knowledge](../knowledge/README.md)
