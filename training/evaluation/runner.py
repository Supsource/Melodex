"""Smoke evaluation over a DataLoader (no real metrics yet)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import torch
from torch.utils.data import DataLoader

from models.placeholder import PlaceholderModel


@dataclass(frozen=True)
class EvaluationSummary:
    batches: int
    sequences: int
    mean_valid_tokens: float
    notes: str = "Scaffold evaluation — no model quality metrics yet."


@torch.no_grad()
def evaluate_dataloader(
    model: PlaceholderModel,
    dataloader: DataLoader[Any],
    *,
    device: str = "cpu",
    max_batches: int | None = None,
) -> EvaluationSummary:
    model.eval()
    model.to(device)
    batches = 0
    sequences = 0
    valid_sum = 0
    for batch in dataloader:
        input_ids = batch["input_ids"].to(device)
        attention_mask = batch["attention_mask"].to(device)
        _ = model(input_ids, attention_mask)
        batches += 1
        sequences += int(input_ids.size(0))
        valid_sum += int(batch["valid_token_count"].sum().item())
        if max_batches is not None and batches >= max_batches:
            break
    mean_valid = float(valid_sum) / sequences if sequences else 0.0
    return EvaluationSummary(
        batches=batches,
        sequences=sequences,
        mean_valid_tokens=mean_valid,
    )
