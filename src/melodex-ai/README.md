# Melodex AI

Foundational packages for Melodex’s AI-native music stack.

The **Music Knowledge Layer** (`knowledge/`) is the single source of truth for musical ontology—instruments, roles, techniques, theory objects, genres, moods, and typed relationships. Entities describe themselves; the knowledge graph owns all cross-entity relationships. Future models, directors, and datasets should depend on this layer rather than on DAW project types or ad-hoc string labels.

See [knowledge/README.md](./knowledge/README.md) for architecture and design rationale (schema `2.0.0`).
