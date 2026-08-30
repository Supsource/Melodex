#!/usr/bin/env python3
"""Train Tansen v1 (spec architecture) on first-party TES-1 synthetic data.

Research checkpoint only: does not lift legal hold or become the product default.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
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


def _hash_dir(data_dir: Path) -> str:
    h = hashlib.sha256()
    for name in ("manifest.json", "train.json", "validation.json", "test.json"):
        p = data_dir / name
        if p.is_file():
            h.update(p.read_bytes())
    return h.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default=str(ROOT / "outputs" / "datasets" / "tansen_tes1_d2"))
    parser.add_argument("--out", default=str(ROOT / "outputs" / "tansen" / "exp_real_v1"))
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--max-steps", type=int, default=15000)
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument("--max-length", type=int, default=512)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--n-synthetic", type=int, default=5000)
    parser.add_argument("--lr", type=float, default=3e-4)
    parser.add_argument("--warmup-steps", type=int, default=100)
    parser.add_argument("--rebuild-data", action="store_true")
    parser.add_argument("--tiny", action="store_true", help="CI-only tiny model — not the real experiment")
    parser.add_argument(
        "--local-pitch",
        action="store_true",
        help="Previous-melody-pitch conditioning (Tansen 1.1.0-local-pitch)",
    )
    args = parser.parse_args()

    seed_everything(42)
    data_dir = Path(args.data)
    if args.rebuild_data or not (data_dir / "train.json").is_file():
        print("building shards", args.n_synthetic)
        build_tes1_shards(
            out_dir=data_dir,
            n_synthetic=args.n_synthetic,
            max_length=args.max_length,
        )
    train_ds = Tes1Dataset(data_dir, split="train", max_length=args.max_length)
    sources = {ex.get("source") for ex in train_ds.examples}
    for src in sources:
        assert_corpus_allowed(src)
    if any("pop909" in str(s).lower() or "slakh" in str(s).lower() or "maestro" in str(s).lower() for s in sources):
        raise SystemExit("blocked corpus detected")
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
            "max_seq_len": args.max_length if args.tiny else 1024,
            "control_dim": 32,
            "use_prev_melody_pitch": bool(args.local_pitch),
        }
    }
    if args.tiny:
        cfg["model"]["max_seq_len"] = args.max_length
    model = build_tansen_v1(cfg)
    params = count_parameters(model)
    print("parameters", params, "legal_hold", legal_hold_active(), "device", args.device)
    if not args.tiny:
        if not (10_000_000 <= params["total"] <= 30_000_000):
            raise SystemExit(f"refusing to train: param count {params['total']} outside spec 10-30M")
        if args.local_pitch and params["total"] >= 20_000_000:
            raise SystemExit(f"refusing to train: local-pitch params {params['total']} >= 20M")

    run_dir = Path(args.out) / "runs"
    logger = TrainLogger(run_dir, tensorboard=False)
    ckpt = CheckpointManager(run_dir / "checkpoints", filename_pattern="tansen-epoch-{epoch:04d}")
    t0 = time.perf_counter()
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
            warmup_steps=args.warmup_steps,
            lr=args.lr,
            log_every_n_steps=20,
            history_path=str(run_dir / "metrics.jsonl"),
        ),
    )
    result = trainer.fit()
    elapsed = time.perf_counter() - t0
    print("train_result", {k: result[k] for k in ("best", "global_step") if k in result}, "elapsed_s", round(elapsed, 1))

    last_cpu = {k: v.detach().cpu().contiguous() for k, v in model.state_dict().items()}
    last_path = Path(args.out) / "tansen-1.0.0-last.pt"
    last_path.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "model_state": last_cpu,
            "metadata": {
                "kind": "last_step",
                "tansenVersion": "1.1.0-local-pitch" if args.local_pitch else "1.0.0",
                "global_step": result.get("global_step"),
            },
        },
        last_path,
    )
    packaged = "last_in_memory"
    best_path = run_dir / "checkpoints" / "best_validation_loss.pt"
    if best_path.is_file():
        best_payload = torch.load(best_path, map_location="cpu", weights_only=False)
        model.load_state_dict(best_payload["model_state"])
        packaged = "best_validation_loss"
        print("packaging best_validation_loss.pt", best_payload.get("metadata"))

    corpus_hash = _hash_dir(data_dir)
    extra = {
        "legalHold": True,
        "commercialCleared": False,
        "defaultGeneratorAllowed": False,
        "researchCheckpoint": True,
        "tiny": args.tiny,
        "use_prev_melody_pitch": bool(args.local_pitch),
        "tansenVersion": "1.1.0-local-pitch" if args.local_pitch else "1.0.0",
        "model": cfg["model"],
        "train": {
            "max_steps": args.max_steps,
            "epochs": args.epochs,
            "batch_size": args.batch_size,
            "max_length": args.max_length,
            "lr": args.lr,
            "warmup_steps": args.warmup_steps,
            "seed": 42,
            "device": args.device,
            "n_synthetic": args.n_synthetic,
            "elapsed_s": elapsed,
            "best_val_loss": result.get("best"),
            "global_step": result.get("global_step"),
            "packaged": packaged,
        },
        "datasetVersion": "d3.0.0-synthetic",
        "tokenizerVersion": "tes1-1.0.0",
    }
    pack = save_tansen_pack(
        model,
        args.out,
        dataset_version="d3.0.0-synthetic",
        corpus_hash=corpus_hash,
        extra_meta=extra,
    )
    print("packaged", pack)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
