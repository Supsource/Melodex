<p align="center">
  <img src="../../../assets/images/icon.png" alt="Melodex Studio" width="220" />
</p>

# Melodex AI Corpus Explorer

Internal **developer tooling** for inspecting `CorpusDocument`s before tokenization
and training. **Not** part of the user-facing Melodex application.

**Schema version:** `1.0.0` (`EXPLORER_SCHEMA_VERSION`)

## Quick start

```ts
import { createCorpusExplorer } from '../explorer';
import { createKnowledgeRuntime } from '../knowledge';
import { createCorpusValidator } from '../validation';

const knowledge = createKnowledgeRuntime();
const validation = createCorpusValidator({ knowledge }).validate({ document, knowledge });

const explorer = createCorpusExplorer({
  document,
  knowledge,
  diagnostics: { validation },
  liveAnalytics: true,
});

console.log(explorer.print());
console.log(explorer.findNoteById('nte.1'));
console.log(explorer.navigationTree());
console.log(explorer.diff(otherDocument));
```

## Capabilities

| Area | API |
|------|-----|
| Inspection | `inspectProject/Metadata/Timeline/Track/Clip/Note/Harmony/KnowledgeRefs` |
| Search | `findNoteById`, `findClipById`, `findTrackById`, `findInstrumentUsage`, `findRoleUsage` |
| Navigation | `navigationTree()` — Project → Timeline + Tracks → Clips → Notes |
| Diagnostics | `diagnostics()` — validation / normalization / analytics summaries |
| Pretty print | `print()` / `prettyPrintDiff()` |
| Diff | `diff(other)` / `diffCorpusDocuments(a, b)` |

## Layout

```
explorer/
  schema/        EXPLORER_SCHEMA_VERSION
  locations/     Note/Clip/Track locations
  inspection/    structured inspection views
  navigation/    tree node types
  diagnostics/   validation/normalization/analytics summaries
  diff/          CorpusDiff contracts
  api/           CorpusExplorer interface
  runtime/       createCorpusExplorer + implementations
```

## Non-goals

- Melodex Studio UI / renderer integration
- Tokenization, training, inference
- Mutating corpus documents
