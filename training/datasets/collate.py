"""Batch collation for BuilderDataset items."""

from __future__ import annotations

from typing import Any

import torch


def collate_sequences(batch: list[dict[str, Any]]) -> dict[str, Any]:
    """Stack fixed-length sequences produced by the Dataset Builder packer."""
    input_ids = torch.stack([b["input_ids"] for b in batch], dim=0)
    attention_mask = torch.stack([b["attention_mask"] for b in batch], dim=0)
    out: dict[str, Any] = {
        "input_ids": input_ids,
        "attention_mask": attention_mask,
        "document_id": [b["document_id"] for b in batch],
        "window_index": torch.tensor([b["window_index"] for b in batch], dtype=torch.long),
        "valid_token_count": torch.tensor(
            [b["valid_token_count"] for b in batch], dtype=torch.long
        ),
    }
    if "payloads" in batch[0]:
        out["payloads"] = [b["payloads"] for b in batch]
    return out
