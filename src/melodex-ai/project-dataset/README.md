<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Project Dataset Generator

CorpusDocument → **ProjectExample** `{ prompt, project, metadata }` for the future
Project Foundation Model.

Does **not** train. Does **not** generate audio or melodies.

## Output

```ts
interface ProjectExample {
  prompt: string;
  project: CorpusDocument; // Melodex AI project
  metadata: {
    documentId;      // always preserved
    source;
    sourceItemId?;
    promptProvider;  // 'template' | 'rule' | 'llm'
    promptSpecId;
    datasetId;
    createdAt;
    split?;
  };
}
```

Examples are stored as **JSONL** (one canonical JSON object per line).

## Prompt providers

| Provider | Status |
|----------|--------|
| `template` | Fixed templates filled from document facts |
| `rule` | Ordered rule-composed prompts from structured facts |
| `llm` | Reserved stub (throws if invoked) |

Default generator runs **template + rule** (two examples per document).

## Usage

```ts
import {
  createProjectDatasetGenerator,
  createTemplatePromptProvider,
  createRulePromptProvider,
} from '../project-dataset';

const generator = createProjectDatasetGenerator({
  datasetId: 'project.pairs.v1',
  createdAt: '2026-01-01T00:00:00.000Z',
  // optional: providers: [createTemplatePromptProvider(), createRulePromptProvider()],
});

generator.add(corpusDocument, { split: 'train' });
const build = generator.generate();
const jsonl = build.serialize(); // deterministic
```

## Determinism

- Caller supplies fixed `createdAt` (no wall-clock).
- Documents sorted by id; providers sorted by id.
- Example ids: `{datasetId}:{documentId}:{providerId}:{promptSpecId}`.
- JSONL lines sorted by example id with sorted-key JSON.

## Non-goals

- Training / optimization
- LLM prompt generation (later)
- Studio `MusicProject` conversion
