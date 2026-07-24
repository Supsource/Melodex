# Melodex AI

Foundational packages for Melodex’s AI-native music stack.

| Package | Role |
|---------|------|
| [`knowledge/`](./knowledge/README.md) | Musical ontology + knowledge graph (instruments, roles, techniques, theory, genres, moods). Schema `2.0.0`. |
| [`corpus/`](./corpus/README.md) | Canonical clip-based DAW project document—the internal language for datasets, tokenizers, trainers, and AI editors. Schema `1.0.0`. |
| [`validation/`](./validation/README.md) | Validation contracts for `CorpusDocument` (results, error codes, rules, pipeline, extension registry). Schema `1.0.0`—architecture only. |

**Rule:** corpus documents reference knowledge via canonical IDs; they never duplicate ontology definitions. Every consumer should validate via the Validation Layer before tokenize / train / infer / edit. Studio `MusicProject` is a separate DAW format—adapters may bridge later; Melodex AI components should speak `CorpusDocument`.
