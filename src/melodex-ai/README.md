# Melodex AI

Foundational packages for Melodex’s AI-native music stack.

| Package | Role |
|---------|------|
| [`knowledge/`](./knowledge/README.md) | Musical ontology + knowledge graph contracts + **runtime registry** (`createKnowledgeRuntime`). Schema `2.0.0`. |
| [`corpus/`](./corpus/README.md) | Canonical clip-based DAW project document. Schema `1.0.0`. |
| [`validation/`](./validation/README.md) | Correctness contracts + **runtime** (`createCorpusValidator`). Schema `1.0.0`. |
| [`normalization/`](./normalization/README.md) | Consistency contracts—canonical form, profiles. Schema `1.0.0`. |
| [`datasets/`](./datasets/README.md) | Dataset manifests, capabilities, registry, importer contracts. Schema `1.0.0`. |

**Pipeline:** register dataset → import (future) → validate → normalize → tokenize / train / infer / edit.

**Rule:** corpus documents reference knowledge via canonical IDs; they never duplicate ontology definitions. Normalization never invents musical content. Datasets declare source capabilities; Melodex AI speaks `CorpusDocument`. Studio `MusicProject` remains a separate DAW format.
