# Melodex AI

Foundational packages for Melodex’s AI-native music stack.

| Package | Role |
|---------|------|
| [`knowledge/`](./knowledge/README.md) | Musical ontology + knowledge graph contracts + **runtime registry** (`createKnowledgeRuntime`). Schema `2.0.0`. |
| [`corpus/`](./corpus/README.md) | Canonical clip-based DAW project document. Schema `1.0.0`. |
| [`validation/`](./validation/README.md) | Correctness contracts + **runtime** (`createCorpusValidator`). Schema `1.0.0`. |
| [`normalization/`](./normalization/README.md) | Consistency contracts + **runtime** (`createCorpusNormalizer`). Schema `1.0.0`. |
| [`analytics/`](./analytics/README.md) | Measurement & quality reports + **runtime** (`createAnalyticsRuntime`). Schema `1.0.0`. |
| [`datasets/`](./datasets/README.md) | Dataset manifests, capabilities, registry, importer contracts. Schema `1.0.0`. |
| [`importers/`](./importers/README.md) | Dataset → corpus adapters; **MAESTRO** is the reference end-to-end importer. |
| [`explorer/`](./explorer/README.md) | Internal developer tooling to inspect / search / diff corpus docs (`createCorpusExplorer`). Schema `1.0.0`. |
| [`tokenizer/`](./tokenizer/README.md) | Canonical CorpusDocument ↔ token stream (`createCorpusTokenizer`). Schema `1.0.0`. |
| [`dataset-builder/`](./dataset-builder/README.md) | Tokenized corpora → versioned training shards + manifests (`createDatasetBuilder`). Schema `1.0.0`. |
| [`project-dataset/`](./project-dataset/README.md) | CorpusDocument → prompt↔project JSONL pairs (`createProjectDatasetGenerator`). Schema `1.0.0`. |

Also see top-level [`training/`](../../training/README.md) — Python 3.12 training workspace (config, checkpoints, logging, Dataset Builder loaders). No Transformer yet.

**Pipeline:** register dataset → **import** → validate → normalize → analyze → **explore (dev)** → **tokenize** → **dataset-builder** → **project-dataset** → **Python training/** → train / infer / edit.

**Rule:** corpus documents reference knowledge via canonical IDs; they never duplicate ontology definitions. Normalization never invents musical content. Analytics only measures and reports. Importers never hardcode instrument ontology outside the Knowledge catalog. The Corpus Explorer is developer-only debugging tooling—not part of the Melodex UI. The tokenizer is the canonical Melodex AI symbolic language (deterministic, round-trip). The dataset builder produces reproducible training shards without running training. The project dataset generator produces deterministic prompt→project JSONL pairs without training. The Python `training/` package consumes those shards. Datasets declare source capabilities; Melodex AI speaks `CorpusDocument`. Studio `MusicProject` remains a separate DAW format.
