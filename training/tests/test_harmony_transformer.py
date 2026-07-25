"""Harmony Transformer v0 tests — synthetic data + one-epoch smoke train."""

from __future__ import annotations

from pathlib import Path

import torch
from omegaconf import OmegaConf

from datasets.harmony_dataset import (
    HarmonyDataset,
    HarmonyDocument,
    HarmonyVocab,
    iter_split_loaders,
)
from export.harmony_onnx import export_harmony_onnx
from models.harmony_transformer import HarmonyTransformer, build_harmony_transformer
from training import CheckpointManager, TrainLogger, seed_everything
from training.harmony_trainer import HarmonyTrainer, HarmonyTrainerConfig
from evaluation.tracking import BestMetricTracker

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "harmony_sample"


def test_harmony_vocab_roundtrip() -> None:
    vocab = HarmonyVocab.from_chords(["C:maj", "G:maj", "C:maj"])
    assert vocab.encode("C:maj") == vocab.encode("C:maj")
    assert vocab.decode(vocab.encode("G:maj")) == "G:maj"
    assert vocab.encode("Z:unk") == vocab.unk_id
    restored = HarmonyVocab.from_json(vocab.to_json())
    assert restored.itos == vocab.itos


def test_harmony_dataset_next_chord_alignment() -> None:
    docs = [
        HarmonyDocument("d1", "train", ("C:maj", "G:maj", "Am:min")),
        HarmonyDocument("d2", "train", ("F:maj", "C:maj")),
    ]
    ds = HarmonyDataset(documents=docs, split="train", max_length=16)
    item = ds[0]
    # tokens = BOS C G Am EOS → input len 4, labels = C G Am EOS
    assert item["input_ids"][0].item() == ds.vocab.bos_id
    # First label is first chord
    first_chord = item["labels"][0].item()
    assert ds.vocab.decode(first_chord) == "C:maj"
    assert item["attention_mask"].sum().item() >= 3


def test_harmony_fixture_loaders() -> None:
    vocab, loaders = iter_split_loaders(FIXTURE, batch_size=4, max_length=32)
    assert len(vocab) > 4
    assert "train" in loaders and "validation" in loaders
    batch = next(iter(loaders["train"]))
    assert batch["input_ids"].ndim == 2
    assert batch["labels"].shape == batch["input_ids"].shape


def test_harmony_transformer_forward() -> None:
    model = HarmonyTransformer(vocab_size=32, d_model=64, n_heads=4, n_layers=2, max_seq_len=32)
    ids = torch.randint(0, 32, (2, 8))
    mask = torch.ones(2, 8, dtype=torch.long)
    out = model(ids, mask)
    assert out["logits"].shape == (2, 8, 32)


def test_harmony_smoke_train_one_epoch(tmp_path: Path) -> None:
    seed_everything(0)
    vocab, loaders = iter_split_loaders(FIXTURE, batch_size=4, max_length=32)
    cfg = OmegaConf.create(
        {
            "model": {
                "d_model": 64,
                "n_heads": 4,
                "n_layers": 2,
                "dim_feedforward": 128,
                "dropout": 0.0,
                "max_seq_len": 64,
            }
        }
    )
    model = build_harmony_transformer(cfg, vocab_size=len(vocab), pad_id=vocab.pad_id)
    logger = TrainLogger(run_dir=tmp_path / "run", tensorboard=False, wandb_enabled=False)
    ckpt = CheckpointManager(directory=tmp_path / "ckpts", filename_pattern="epoch-{epoch:04d}")
    tracker = BestMetricTracker(tmp_path / "ckpts", custom_metric="top_1_accuracy")
    trainer = HarmonyTrainer(
        model=model,
        train_loader=loaders["train"],
        val_loader=loaders["validation"],
        logger=logger,
        checkpoint=ckpt,
        best_tracker=tracker,
        config=HarmonyTrainerConfig(
            max_epochs=1,
            lr=1e-3,
            warmup_steps=1,
            early_stopping_patience=0,
            device="cpu",
            log_every_n_steps=1,
        ),
    )
    result = trainer.fit()
    assert result["stopped_epoch"] == 1
    assert (tmp_path / "ckpts" / "last.pt").is_file()

    report = trainer.validate()
    assert "cross_entropy" in report.metrics
    assert "perplexity" in report.metrics
    assert "top_1_accuracy" in report.metrics
    assert "top_5_accuracy" in report.metrics
    assert report.tokens > 0

    onnx_path = export_harmony_onnx(
        model,
        tmp_path / "harmony.onnx",
        sequence_length=16,
    )
    assert onnx_path.is_file()
    logger.close()
