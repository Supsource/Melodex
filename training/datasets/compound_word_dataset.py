"""
PFM v2 — Compound Word dataset for training.

Parallel to project_lm_dataset.py (v1). Reads the same artifact JSON format
but reshapes flat typeIds [T*5] → [T, 5] compound steps.
"""

from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Any

import torch
from torch.utils.data import DataLoader, Dataset

from generation.compound_word import (
    EVENT_PAD,
    FIELD_VOCAB_SIZES,
    NUM_FIELDS,
    PAD_STEP,
)
from generation.structured_request import (
    CONTROL_DIM,
    StructuredGenerationRequest,
    request_to_control_vector,
)
from .builder_dataset import BuilderDataset, load_builder_artifact
from .types import TrainingDatasetArtifact


def _control_from_document_id(document_id: str) -> list[float]:
    """Deterministic pseudo-control (same as v1)."""
    h = hashlib.sha1(document_id.encode("utf-8")).digest()
    energy = (h[0] / 255.0) * 0.5 + 0.35
    genre_bucket = h[1] % 5
    genres = ["electronic", "house", "lofi", "pop", "rock"]
    moods = ["energetic", "chill", "dark", "happy", "groovy"]
    req = StructuredGenerationRequest(
        genre=genres[genre_bucket],
        mood=moods[h[2] % len(moods)],
        energy=energy,
        bars=4 + (h[3] % 5),
        prompt=document_id,
    )
    return request_to_control_vector(req)


class CompoundWordLMDataset(Dataset[dict[str, Any]]):
    """
    Next-token LM over compound word steps.

    Each item:
      input_ids: [T, 5] LongTensor (compound steps)
      attention_mask: [T] LongTensor
      labels: [T, 5] LongTensor (-100 on pad steps)
      control: [CONTROL_DIM] FloatTensor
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
        self.field_vocab_sizes = list(FIELD_VOCAB_SIZES)

    def __len__(self) -> int:
        return len(self.builder)

    def __getitem__(self, index: int) -> dict[str, Any]:
        raw = self.builder[index]
        flat_ids = raw["input_ids"]  # [T*5] flat
        valid_steps = int(raw["valid_token_count"])  # number of valid STEPS

        # Reshape flat [T*5] → [T, 5]
        total_flat = flat_ids.numel()
        n_steps = total_flat // NUM_FIELDS
        ids_2d = flat_ids[:n_steps * NUM_FIELDS].view(n_steps, NUM_FIELDS)

        # Truncate/pad to max_length steps
        if n_steps > self.max_length:
            ids_2d = ids_2d[:self.max_length]
            valid_steps = min(valid_steps, self.max_length)
        elif n_steps < self.max_length:
            pad_n = self.max_length - n_steps
            pad_block = torch.zeros(pad_n, NUM_FIELDS, dtype=torch.long)
            ids_2d = torch.cat([ids_2d, pad_block], dim=0)

        # Attention mask: 1 for valid steps, 0 for pad
        attention_mask = torch.zeros(self.max_length, dtype=torch.long)
        if valid_steps > 0:
            attention_mask[:valid_steps] = 1

        # Labels: copy of ids, masked to -100 on pad positions
        labels = ids_2d.clone()
        labels[attention_mask.eq(0)] = -100

        control = torch.tensor(
            _control_from_document_id(str(raw["document_id"])),
            dtype=torch.float32,
        )

        return {
            "input_ids": ids_2d,           # [T, 5]
            "attention_mask": attention_mask,  # [T]
            "labels": labels,               # [T, 5]
            "control": control,             # [CONTROL_DIM]
            "document_id": raw["document_id"],
            "valid_token_count": valid_steps,
        }


def collate_compound_word(batch: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "input_ids": torch.stack([b["input_ids"] for b in batch], dim=0),       # [B, T, 5]
        "attention_mask": torch.stack([b["attention_mask"] for b in batch], dim=0),  # [B, T]
        "labels": torch.stack([b["labels"] for b in batch], dim=0),             # [B, T, 5]
        "control": torch.stack([b["control"] for b in batch], dim=0),           # [B, C]
        "document_id": [b["document_id"] for b in batch],
        "valid_token_count": torch.tensor(
            [b["valid_token_count"] for b in batch], dtype=torch.long
        ),
    }


def iter_compound_word_loaders(
    root: str | Path,
    *,
    batch_size: int = 8,
    max_length: int = 256,
    num_workers: int = 0,
) -> tuple[list[int], int, dict[str, DataLoader[Any]]]:
    """
    Returns (field_vocab_sizes, pad_id, loaders_by_split).
    """
    artifact = load_builder_artifact(root)
    loaders: dict[str, DataLoader[Any]] = {}
    pad_id = artifact.pad_id

    for split in ("train", "validation", "test"):
        try:
            ds = CompoundWordLMDataset(
                root, split=split, max_length=max_length, artifact=artifact
            )
        except ValueError:
            continue
        loaders[split] = DataLoader(
            ds,
            batch_size=batch_size,
            shuffle=split == "train",
            num_workers=num_workers,
            collate_fn=collate_compound_word,
        )

    if "train" not in loaders:
        raise ValueError(f"No train split in compound word dataset at {root}")

    return list(FIELD_VOCAB_SIZES), pad_id, loaders


__all__ = [
    "CONTROL_DIM",
    "CompoundWordLMDataset",
    "collate_compound_word",
    "iter_compound_word_loaders",
]
