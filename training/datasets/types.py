"""Typed views of Melodex Dataset Builder JSON artifacts."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class PackedSequence:
    document_id: str
    window_index: int
    type_ids: list[int]
    payloads: list[Any]
    valid_token_count: int

    @classmethod
    def from_json(cls, raw: dict[str, Any]) -> PackedSequence:
        return cls(
            document_id=str(raw["documentId"]),
            window_index=int(raw["windowIndex"]),
            type_ids=[int(x) for x in raw["typeIds"]],
            payloads=list(raw.get("payloads") or []),
            valid_token_count=int(raw["validTokenCount"]),
        )


@dataclass(frozen=True)
class TokenShard:
    id: str
    split: str
    index: int
    sequence_count: int
    token_count: int
    sequences: tuple[PackedSequence, ...]

    @classmethod
    def from_json(cls, raw: dict[str, Any]) -> TokenShard:
        sequences = tuple(PackedSequence.from_json(s) for s in raw.get("sequences", []))
        return cls(
            id=str(raw["id"]),
            split=str(raw["split"]),
            index=int(raw["index"]),
            sequence_count=int(raw["sequenceCount"]),
            token_count=int(raw["tokenCount"]),
            sequences=sequences,
        )


@dataclass(frozen=True)
class TrainingDatasetArtifact:
    """In-memory Dataset Builder serialize() / directory load result."""

    manifest: dict[str, Any]
    vocabulary_manifest: dict[str, Any]
    shards: tuple[TokenShard, ...]

    @property
    def dataset_id(self) -> str:
        return str(self.manifest["datasetId"])

    @property
    def pad_id(self) -> int:
        return int(self.vocabulary_manifest["padId"])

    @property
    def eos_id(self) -> int:
        return int(self.vocabulary_manifest["eosId"])

    @property
    def vocab_size_hint(self) -> int:
        return int(self.vocabulary_manifest["vocabSizeHint"])

    def shards_for_split(self, split: str) -> tuple[TokenShard, ...]:
        return tuple(s for s in self.shards if s.split == split)

    def sequences_for_split(self, split: str) -> tuple[PackedSequence, ...]:
        out: list[PackedSequence] = []
        for shard in self.shards_for_split(split):
            out.extend(shard.sequences)
        return tuple(out)
