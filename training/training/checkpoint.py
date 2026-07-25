"""Checkpoint save/load scaffolding (no trainer loop)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import torch


@dataclass
class CheckpointManager:
    """Filesystem checkpoint helper for future Melodex trainers."""

    directory: Path
    filename_pattern: str = "epoch-{epoch:04d}.pt"
    save_last: bool = True

    def __post_init__(self) -> None:
        self.directory = Path(self.directory)
        self.directory.mkdir(parents=True, exist_ok=True)

    def path_for_epoch(self, epoch: int) -> Path:
        name = self.filename_pattern.format(epoch=epoch)
        if not name.endswith(".pt"):
            name = f"{name}.pt"
        return self.directory / name

    def save(
        self,
        *,
        epoch: int,
        model_state: dict[str, Any] | None = None,
        optimizer_state: dict[str, Any] | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> Path:
        payload: dict[str, Any] = {
            "epoch": epoch,
            "model_state": model_state or {},
            "optimizer_state": optimizer_state or {},
            "metadata": metadata or {},
        }
        path = self.path_for_epoch(epoch)
        torch.save(payload, path)
        if self.save_last:
            torch.save(payload, self.directory / "last.pt")
            meta_path = self.directory / "last.json"
            meta_path.write_text(
                json.dumps({"epoch": epoch, "path": str(path)}, indent=2, sort_keys=True)
                + "\n",
                encoding="utf-8",
            )
        return path

    def load(self, path: str | Path) -> dict[str, Any]:
        loaded = torch.load(Path(path), map_location="cpu", weights_only=False)
        if not isinstance(loaded, dict):
            raise TypeError(f"Checkpoint must be a dict, got {type(loaded)}")
        return loaded

    def load_last(self) -> dict[str, Any] | None:
        last = self.directory / "last.pt"
        if not last.is_file():
            return None
        return self.load(last)
