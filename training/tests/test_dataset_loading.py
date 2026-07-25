"""Smoke tests for Dataset Builder artifact loading (no GPU / no training)."""

from __future__ import annotations

from pathlib import Path

import torch
from torch.utils.data import DataLoader

from datasets import BuilderDataset, collate_sequences, load_builder_artifact
from training.checkpoint import CheckpointManager
from models import build_placeholder_model
from omegaconf import OmegaConf

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "sample_dataset"


def test_load_builder_artifact_fixture() -> None:
    artifact = load_builder_artifact(FIXTURE)
    assert artifact.dataset_id == "training.fixture.sample"
    assert artifact.pad_id == 0
    assert artifact.eos_id == 1
    assert len(artifact.sequences_for_split("train")) == 1
    assert len(artifact.sequences_for_split("validation")) == 1


def test_builder_dataset_and_collate() -> None:
    ds = BuilderDataset(FIXTURE, split="train")
    assert len(ds) == 1
    item = ds[0]
    assert item["input_ids"].dtype == torch.long
    assert item["input_ids"].shape == (16,)
    assert int(item["attention_mask"].sum()) == item["valid_token_count"]

    loader = DataLoader(ds, batch_size=1, collate_fn=collate_sequences)
    batch = next(iter(loader))
    assert batch["input_ids"].shape == (1, 16)


def test_checkpoint_roundtrip(tmp_path: Path) -> None:
    cfg = OmegaConf.create({"model": {"vocab_size": None, "pad_id": None}})
    artifact = load_builder_artifact(FIXTURE)
    model = build_placeholder_model(
        cfg, vocab_size=artifact.vocab_size_hint, pad_id=artifact.pad_id
    )
    mgr = CheckpointManager(tmp_path / "ckpts")
    path = mgr.save(epoch=0, model_state=model.state_dict(), metadata={"ok": True})
    loaded = mgr.load(path)
    assert loaded["epoch"] == 0
    assert "model_state" in loaded
    assert mgr.load_last() is not None
