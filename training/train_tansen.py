#!/usr/bin/env python3
"""Smoke-train Tansen v1 on first-party TES-1 synthetic data and package weights."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import torch
from torch.utils.data import DataLoader

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from datasets.license_policy import assert_corpus_allowed, legal_hold_active
from datasets.tes1_dataset import Tes1Dataset, build_tes1_shards, collate_tes1
from export.tansen_packaging import save_tansen_pack
from models.tansen_v1 import build_tansen_v1, count_parameters
from training.checkpoint import CheckpointManager
from training.logging import TrainLogger
from training.seed import seed_everything
from training.tansen_trainer import TansenTrainer, TansenTrainerConfig


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default=str(ROOT / "outputs" / "datasets" / "tansen_tes1"))
    parser.add_argument("--out", default=str(ROOT / "outputs" / "tansen" / "released"))
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--max-steps", type=int, default=8)
    parser.add_argument("--batch-size", type=int, default=2)
    parser.add_argument("--max-length", type=int, default=128)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--n-synthetic", type=int, default=24)
    parser.add_argument("--tiny", action="store_true", help="4-layer tiny model for CI")
    args = parser.parse_args()

    seed_everything(42)
    data_dir = Path(args.data)
    if not (data_dir / "train.json").is_file():
        build_tes1_shards(
            out_dir=data_dir,
            n_synthetic=args.n_synthetic,
            max_length=args.max_length,
        )
    train_ds = Tes1Dataset(data_dir, split="train", max_length=args.max_length)
    for ex in train_ds.examples:
        assert_corpus_allowed(ex.get("source"))
    val_path = data_dir / "validation.json"
    val_loader = None
    if val_path.is_file() and json.loads(val_path.read_text()).get("examples"):
        val_ds = Tes1Dataset(data_dir, split="validation", max_length=args.max_length)
        val_loader = DataLoader(val_ds, batch_size=args.batch_size, collate_fn=collate_tes1)

    cfg = {
        "model": {
            "d_model": 128 if args.tiny else 384,
            "n_heads": 4 if args.tiny else 8,
            "n_layers": 2 if args.tiny else 8,
            "dim_feedforward": 256 if args.tiny else 1536,
            "dropout": 0.1,
            "max_seq_len": max(args.max_length, 256 if args.tiny else 1024),
            "control_dim": 32,
        }
    }
    # tiny max_seq must match dataset windows
    if args.tiny:
        cfg["model"]["max_seq_len"] = args.max_length
    model = build_tansen_v1(cfg)
    print("parameters", count_parameters(model), "legal_hold", legal_hold_active())

    run_dir = Path(args.out) / "runs"
    logger = TrainLogger(run_dir, tensorboard=False)
    ckpt = CheckpointManager(run_dir / "checkpoints", filename_pattern="tansen-epoch-{epoch:04d}")
    trainer = TansenTrainer(
        model=model,
        train_loader=DataLoader(
            train_ds, batch_size=args.batch_size, shuffle=True, collate_fn=collate_tes1
        ),
        val_loader=val_loader,
        logger=logger,
        checkpoint=ckpt,
        config=TansenTrainerConfig(
            max_epochs=args.epochs,
            max_steps=args.max_steps,
            device=args.device,
            warmup_steps=2,
        ),
    )
    result = trainer.fit()
    print("train_result", result)
    pack = save_tansen_pack(
        model,
        args.out,
        dataset_version="d1.0.0-synthetic",
        extra_meta={
            "legalHold": legal_hold_active(),
            "defaultGeneratorAllowed": False,
            "tiny": args.tiny,
            "model": cfg["model"],
        },
    )
    print("packaged", pack)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
