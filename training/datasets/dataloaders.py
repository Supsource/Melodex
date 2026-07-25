"""DataLoader helpers for Melodex training."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from omegaconf import DictConfig
from torch.utils.data import DataLoader

from .builder_dataset import BuilderDataset
from .collate import collate_sequences


def create_dataloader(cfg: DictConfig, *, split: str | None = None) -> DataLoader[Any]:
    """Build a DataLoader from Hydra `data` config."""
    split_name = split or str(cfg.split)
    dataset = BuilderDataset(
        root=Path(str(cfg.root)),
        split=split_name,
        include_payloads=bool(cfg.get("include_payloads", False)),
    )
    return DataLoader(
        dataset,
        batch_size=int(cfg.batch_size),
        shuffle=bool(cfg.get("shuffle", False)) and split_name == "train",
        num_workers=int(cfg.get("num_workers", 0)),
        pin_memory=bool(cfg.get("pin_memory", False)),
        drop_last=bool(cfg.get("drop_last", False)),
        collate_fn=collate_sequences,
    )
