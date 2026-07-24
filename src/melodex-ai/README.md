# Melodex AI

Foundational packages for Melodex’s AI-native music stack.

| Package | Role |
|---------|------|
| [`knowledge/`](./knowledge/README.md) | Musical ontology + knowledge graph. Schema `2.0.0`. |
| [`corpus/`](./corpus/README.md) | Canonical clip-based DAW project document. Schema `1.0.0`. |
| [`validation/`](./validation/README.md) | Correctness contracts for `CorpusDocument`. Schema `1.0.0`. |
| [`normalization/`](./normalization/README.md) | Consistency contracts—canonical form, transform logs, profiles. Schema `1.0.0`. |

**Pipeline:** validate → normalize → tokenize / train / infer / edit.

**Rule:** corpus documents reference knowledge via canonical IDs; they never duplicate ontology definitions. Normalization never invents musical content—only standardizes or fills documented defaults. Studio `MusicProject` is a separate DAW format; Melodex AI components speak `CorpusDocument`.
