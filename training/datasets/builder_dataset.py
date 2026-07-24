"""Load Melodex Dataset Builder outputs from disk + PyTorch Dataset."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import torch
from torch.utils.data import Dataset

from .types import PackedSequence, TokenShard, TrainingDatasetArtifact


@dataclass(frozen=True)
class BuilderDatasetPaths:
    """Resolved paths for a Dataset Builder export."""

    root: Path
    dataset_json: Path | None
    manifest_json: Path | None
    vocabulary_json: Path | None
    shards_dir: Path | None


def resolve_dataset_paths(root: str | Path) -> BuilderDatasetPaths:
    root_path = Path(root).expanduser().resolve()
    if not root_path.exists():
        raise FileNotFoundError(f"Dataset root not found: {root_path}")

    if root_path.is_file():
        if root_path.suffix.lower() != ".json":
            raise ValueError(f"Expected a .json dataset file, got: {root_path}")
        return BuilderDatasetPaths(
            root=root_path.parent,
            dataset_json=root_path,
            manifest_json=None,
            vocabulary_json=None,
            shards_dir=None,
        )

    dataset_json = root_path / "dataset.json"
    manifest_json = root_path / "manifest.json"
    vocabulary_json = root_path / "vocabulary.json"
    shards_dir = root_path / "shards"

    return BuilderDatasetPaths(
        root=root_path,
        dataset_json=dataset_json if dataset_json.is_file() else None,
        manifest_json=manifest_json if manifest_json.is_file() else None,
        vocabulary_json=vocabulary_json if vocabulary_json.is_file() else None,
        shards_dir=shards_dir if shards_dir.is_dir() else None,
    )


def _read_json(path: Path) -> Any:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def _artifact_from_serialize_dict(raw: dict[str, Any]) -> TrainingDatasetArtifact:
    if "manifest" not in raw or "vocabularyManifest" not in raw or "shards" not in raw:
        raise KeyError(
            "Invalid Dataset Builder serialize() JSON — expected keys: "
            "manifest, vocabularyManifest, shards"
        )
    shards = tuple(TokenShard.from_json(s) for s in raw["shards"])
    return TrainingDatasetArtifact(
        manifest=dict(raw["manifest"]),
        vocabulary_manifest=dict(raw["vocabularyManifest"]),
        shards=shards,
    )


def load_builder_artifact(root: str | Path) -> TrainingDatasetArtifact:
    """
    Load a Dataset Builder artifact.

    Supported layouts:
    1. `dataset.json` — full `serialize()` object
       `{ manifest, vocabularyManifest, shards }`
    2. Directory with `manifest.json`, `vocabulary.json`, and `shards/*.json`
    3. Direct path to a serialize() JSON file
    """
    paths = resolve_dataset_paths(root)

    if paths.dataset_json is not None:
        raw = _read_json(paths.dataset_json)
        return _artifact_from_serialize_dict(raw)

    if paths.manifest_json is None or paths.vocabulary_json is None:
        raise FileNotFoundError(
            "Expected dataset.json or (manifest.json + vocabulary.json) under "
            f"{paths.root}"
        )

    manifest = _read_json(paths.manifest_json)
    vocabulary = _read_json(paths.vocabulary_json)

    if paths.shards_dir is None:
        raise FileNotFoundError(f"Missing shards directory: {paths.root / 'shards'}")

    shards = tuple(
        TokenShard.from_json(_read_json(shard_path))
        for shard_path in sorted(paths.shards_dir.glob("*.json"))
    )

    return TrainingDatasetArtifact(
        manifest=manifest,
        vocabulary_manifest=vocabulary,
        shards=shards,
    )


class BuilderDataset(Dataset[dict[str, Any]]):
    """
    Consumes Melodex AI Dataset Builder output.

    Each item:
      {
        "input_ids": LongTensor [T],
        "attention_mask": LongTensor [T],
        "document_id": str,
        "window_index": int,
        "valid_token_count": int,
        "payloads": optional list
      }
    """

    def __init__(
        self,
        root: str | Path,
        *,
        split: str = "train",
        include_payloads: bool = False,
        artifact: TrainingDatasetArtifact | None = None,
    ) -> None:
        self.root = Path(root)
        self.split = split
        self.include_payloads = include_payloads
        self.artifact = artifact or load_builder_artifact(root)
        self.sequences: tuple[PackedSequence, ...] = self.artifact.sequences_for_split(split)
        self.pad_id = self.artifact.pad_id

        if len(self.sequences) == 0:
            raise ValueError(
                f"No sequences for split={split!r} in dataset {self.artifact.dataset_id!r}"
            )

    def __len__(self) -> int:
        return len(self.sequences)

    def __getitem__(self, index: int) -> dict[str, Any]:
        seq = self.sequences[index]
        input_ids = torch.tensor(seq.type_ids, dtype=torch.long)
        valid = min(seq.valid_token_count, input_ids.numel())
        attention_mask = torch.zeros_like(input_ids)
        if valid > 0:
            attention_mask[:valid] = 1

        item: dict[str, Any] = {
            "input_ids": input_ids,
            "attention_mask": attention_mask,
            "document_id": seq.document_id,
            "window_index": seq.window_index,
            "valid_token_count": seq.valid_token_count,
        }
        if self.include_payloads:
            item["payloads"] = list(seq.payloads)
        return item
