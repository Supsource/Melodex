<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI Validation Layer

Architectural contracts **and runtime** for validating every `CorpusDocument` **before**
tokenizers, trainers, inference engines, or AI editors consume it.

**Schema version:** `1.0.0` (`VALIDATION_SCHEMA_VERSION`)

## Runtime (Milestone 2)

```ts
import { createKnowledgeRuntime } from '../knowledge';
import { createCorpusValidator } from '../validation';

const knowledge = createKnowledgeRuntime();
const validator = createCorpusValidator({ knowledge });
const result = validator.validate({ document, knowledge });
// result.valid / result.errors / result.warnings — never throws for rule findings
```

Disable rules: `createCorpusValidator({ knowledge, disabledRuleIds: ['core.technique_exists'] })`  
or `pipeline.withoutRule(id)`.

## Principles

1. **Corpus in, findings out** — Rules read a `ValidationContext` (document + `KnowledgeRegistry`) and emit `ValidationError`s.
2. **No ontology duplication** — Knowledge existence checks go through `KnowledgeRegistry`.
3. **Stable codes** — `ValidationErrorCode` values are machine-readable public API.
4. **Modular pipeline** — Rules register independently; aggregation is configurable.
5. **Extensible** — AI modules register custom rules via `CustomValidatorRegistry` without editing core.

## Layout

```
validation/
  schema/       VALIDATION_SCHEMA_VERSION
  result/       ValidationResult
  error/        ValidationError + ValidationErrorCode
  context/      ValidationContext + options
  rules/        ValidationRule + CORE_RULE_CATALOG (descriptors)
  pipeline/     ValidatorPipeline + CorpusValidator (contracts)
  registry/     CustomValidatorRegistry extension points
  runtime/      createCorpusValidator + core rule implementations
```

## ValidationResult

```ts
interface ValidationResult {
  valid: boolean;          // true iff errors.length === 0
  errors: ValidationError[];
  warnings: ValidationError[];
}
```

Warnings never set `valid` to false.

## ValidationError

| Field | Purpose |
|-------|---------|
| `code` | Stable machine code (`UNKNOWN_INSTRUMENT`, … or `CUSTOM.*`) |
| `severity` | `error` \| `warning` |
| `path` | JSON Pointer–style location (`/clips/0/content/notes/2`) |
| `message` | Human explanation |
| `suggestion` | Repair hint |
| `ruleId` | Optional producing rule |

## Core rule catalog (descriptors)

Examples (see `CORE_RULE_CATALOG`):

- Instrument / role / technique / chord / scale / key / genre / mood / time signature exists
- Notes inside clip; positive durations; valid MIDI pitch range
- Tempo map starts at tick 0 (or `defaultBpm`); tempo coverage
- No invalid overlapping clip ranges on a track
- Unique ids; schema pins present; track refs resolve

Concrete `ValidationRule.check` implementations are **out of scope** here.

## Pipeline

`ValidatorPipeline` supports `withRule` / `withoutRule` / `withAggregation`
(`collect_all` | `fail_fast`) and a `validate(document, knowledge, options)` signature.

`CorpusValidator` is the façade consumers should call.

## Custom validators (future AI modules)

```ts
// Rule id:  custom.my_model.phrase_length
// Error:    CUSTOM.MY_MODEL_PHRASE_LENGTH
registry.register(myRule, { priority: 100 });
host.createExtendedPipeline(corePipeline);
```

Do not add custom codes to `ValidationErrorCode`; use `CUSTOM_CODE_PREFIX`.

## Non-goals

- Dataset-specific or importer logic
- Tokenizers / trainers / inference / AI model code
- Normalization runtime (separate milestone)
- Studio DAW validation

## Related

- [Corpus Schema](../corpus/README.md)
- [Knowledge Layer](../knowledge/README.md)
