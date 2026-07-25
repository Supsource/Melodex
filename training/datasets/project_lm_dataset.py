"""
Project Foundation Model dataset — causal LM over Dataset Builder typeIds
with structured-request control vectors.
"""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

import torch
from torch.utils.data import DataLoader, Dataset

from generation.structured_request import (
    CONTROL_DIM,
    StructuredGenerationRequest,
    request_to_control_vector,
)
from .builder_dataset import BuilderDataset, load_builder_artifact
from .types import TrainingDatasetArtifact


def _control_from_document_id(document_id: str) -> list[float]:
    """Deterministic pseudo-control when no prompt metadata is available."""
    h = hashlib.sha1(document_id.encode("utf-8")).digest()
    energy = (h[0] / 255.0) * 0.5 + 0.35
    genre_bucket = h[1] % 5
    genres = ["electronic", "house", "lofi", "pop", "rock"]
    moods = ["energetic", "chill", "dark", "happy", "groovy"]
    req = StructuredGenerationRequest(
        genre=genres[genre_bucket],
        mood=moods[h[2] % len(moods)],
        energy=energy,
        bars=4 + (h[3] % 5),  # 4–8
        prompt=document_id,
    )
    return request_to_control_vector(req)


class ProjectLMDataset(Dataset[dict[str, Any]]):
    """
    Next-token LM over Melodex Dataset Builder typeId streams.

    Each item:
      input_ids, attention_mask, labels (-100 on pad), control [CONTROL_DIM]
    """

    def __init__(
        self,
        root: str | Path,
        *,
        split: str = "train",
        max_length: int = 256,
        artifact: TrainingDatasetArtifact | None = None,
    ) -> None:
        self.builder = BuilderDataset(
            root, split=split, include_payloads=False, artifact=artifact
        )
        self.max_length = max_length
        self.pad_id = self.builder.pad_id
        self.eos_id = self.builder.artifact.eos_id
        self.vocab_size = max(
            self.builder.artifact.vocab_size_hint,
            max(
                (max(seq.type_ids) for seq in self.builder.sequences),
                default=0,
            )
            + 1,
        )

    def __len__(self) -> int:
        return len(self.builder)

    def __getitem__(self, index: int) -> dict[str, Any]:
        raw = self.builder[index]
        ids = raw["input_ids"]
        mask = raw["attention_mask"]
        valid = int(raw["valid_token_count"])

        # Truncate to max_length
        if ids.numel() > self.max_length:
            ids = ids[: self.max_length]
            mask = mask[: self.max_length]
            valid = min(valid, self.max_length)
        elif ids.numel() < self.max_length:
            pad_n = self.max_length - ids.numel()
            ids = torch.cat(
                [ids, torch.full((pad_n,), self.pad_id, dtype=torch.long)]
            )
            mask = torch.cat([mask, torch.zeros(pad_n, dtype=torch.long)])

        # Causal LM: predict next token; ignore pad positions
        labels = ids.clone()
        labels[mask.eq(0)] = -100
        # Do not train on predicting padding after EOS shift — standard CE on all valid
        # Shift handled in trainer via logits[..., :-1] vs labels[..., 1:]
        control = torch.tensor(
            _control_from_document_id(str(raw["document_id"])),
            dtype=torch.float32,
        )

        return {
            "input_ids": ids,
            "attention_mask": mask,
            "labels": labels,
            "control": control,
            "document_id": raw["document_id"],
            "valid_token_count": valid,
        }


def collate_project_lm(batch: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "input_ids": torch.stack([b["input_ids"] for b in batch], dim=0),
        "attention_mask": torch.stack([b["attention_mask"] for b in batch], dim=0),
        "labels": torch.stack([b["labels"] for b in batch], dim=0),
        "control": torch.stack([b["control"] for b in batch], dim=0),
        "document_id": [b["document_id"] for b in batch],
        "valid_token_count": torch.tensor(
            [b["valid_token_count"] for b in batch], dtype=torch.long
        ),
    }


def iter_project_lm_loaders(
    root: str | Path,
    *,
    batch_size: int = 8,
    max_length: int = 256,
    num_workers: int = 0,
) -> tuple[int, int, dict[str, DataLoader[Any]]]:
    """
    Returns (vocab_size, pad_id, loaders_by_split).
    """
    artifact = load_builder_artifact(root)
    loaders: dict[str, DataLoader[Any]] = {}
    vocab_size = artifact.vocab_size_hint
    pad_id = artifact.pad_id

    for split in ("train", "validation", "test"):
        try:
            ds = ProjectLMDataset(
                root, split=split, max_length=max_length, artifact=artifact
            )
        except ValueError:
            continue
        vocab_size = max(vocab_size, ds.vocab_size)
        loaders[split] = DataLoader(
            ds,
            batch_size=batch_size,
            shuffle=split == "train",
            num_workers=num_workers,
            collate_fn=collate_project_lm,
        )

    if "train" not in loaders:
        raise ValueError(f"No train split in Project LM dataset at {root}")

    return vocab_size, pad_id, loaders


__all__ = [
    "CONTROL_DIM",
    "ProjectLMDataset",
    "collate_project_lm",
    "iter_project_lm_loaders",
]
