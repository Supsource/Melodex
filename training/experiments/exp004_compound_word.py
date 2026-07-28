#!/usr/bin/env python3
"""
Experiment 004 — PFM v2 Compound Word Baseline

Train the PFM v2 (Compound Word representation) on the same POP909 corpus
as Exp001, then compare against Exp001 results.

Only one variable changes: the training representation (flat v1 → CP v2).
All hyperparameters, data splits, and evaluation are identical.

Usage:
  cd training && . .venv/bin/activate
  python -m experiments.exp004_compound_word \\
    --device mps \\
    --epochs 8

Options:
  --skip-train     Reuse an existing run dir
  --epochs N       Override max epochs (default 8)
  --device cpu|mps|cuda
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import shutil
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import torch
from omegaconf import OmegaConf
from torch.utils.data import DataLoader

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from analysis.musical_failure_analyzer import (
    analysis_to_flat_row,
    analyze_document,
    iter_project_files,
    lead_melody_notes,
    load_documents,
    write_analyses_csv,
)
from benchmarks.producer_brain_benchmark import BENCHMARK_PROMPTS
from datasets.compound_word_dataset import (
    CompoundWordLMDataset,
    collate_compound_word,
)
from evaluation.arrangement_metrics import score_arrangement
from evaluation.tracking import BestMetricTracker
from generation import generate_project
from generation.compound_word import decode_compound_steps, FIELD_VOCAB_SIZES
from generation.corpus_to_midi import write_corpus_midi
from generation.production_plan import production_plan_to_request
from generation.structured_request import StructuredGenerationRequest, request_to_control_vector
from models.project_foundation_v2 import (
    ProjectFoundationModelV2,
    build_project_foundation_model_v2,
)
from tools.densify_compound_word import (
    TOKENIZER_VERSION,
    densify_compound_word,
)
from tools.build_phrase_vocabulary import _load_documents
from training.checkpoint import CheckpointManager
from training.logging import TrainLogger
from training.compound_word_trainer import (
    CompoundWordTrainer,
    CompoundWordTrainerConfig,
)
from training.seed import seed_everything

EXPERIMENT_ID = "exp004_compound_word"
SEED = 42
CORPUS_DIR = ROOT / "outputs" / "corpus" / "real"
CORPUS_DOCS = CORPUS_DIR / "documents"
CORPUS_VALIDATION = CORPUS_DIR / "report" / "validation.json"
DATASET_DIR = ROOT / "outputs" / "datasets" / "compound_word_pop909"
DATASET_JSON = DATASET_DIR / "dataset.json"

# Same model architecture as Exp001
MODEL_CFG = {
    "name": "project_foundation_v2",
    "d_model": 256,
    "n_heads": 8,
    "n_layers": 6,
    "dim_feedforward": 1024,
    "dropout": 0.1,
    "max_seq_len": 512,
    "control_dim": 32,
}

# Same training args as Exp001
TRAIN_ARGS = {
    "max_epochs": 8,
    "lr": 3.0e-4,
    "weight_decay": 0.01,
    "warmup_steps": 50,
    "early_stopping_patience": 4,
    "batch_size": 8,
    "max_length": 256,
    "grad_clip": 1.0,
}


def _pick_device(requested: str | None) -> str:
    if requested:
        return requested
    if torch.backends.mps.is_available():
        return "mps"
    if torch.cuda.is_available():
        return "cuda"
    return "cpu"


def _require_corpus_gate() -> dict[str, Any]:
    if not CORPUS_VALIDATION.is_file():
        raise SystemExit(
            f"Missing corpus validation at {CORPUS_VALIDATION}. "
            "Run npm run corpus:build first."
        )
    report = json.loads(CORPUS_VALIDATION.read_text(encoding="utf-8"))
    if not report.get("passed"):
        raise SystemExit(
            f"Corpus validation failed: {report.get('failures')}. Do not train."
        )
    if not CORPUS_DOCS.is_dir():
        raise SystemExit(f"Missing corpus documents at {CORPUS_DOCS}")
    return report


def _densify_and_gate(out_dir: Path) -> dict[str, Any]:
    docs = _load_documents(CORPUS_DOCS)
    artifact = densify_compound_word(
        docs,
        max_length=TRAIN_ARGS["max_length"],
        stride=TRAIN_ARGS["max_length"] // 2,
        dataset_id="compound_word.pop909.exp004",
        source_path=str(CORPUS_DOCS),
    )
    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    DATASET_JSON.write_text(json.dumps(artifact, indent=2) + "\n", encoding="utf-8")

    shutil.copy2(DATASET_JSON, out_dir / "dataset.json")
    return {
        "artifact": artifact,
        "corpusHash": artifact["manifest"]["corpusHash"],
        "tokenizerVersion": TOKENIZER_VERSION,
        "statistics": artifact["manifest"]["statistics"],
    }


def _train(run_dir: Path, device: str, epochs: int) -> dict[str, Any]:
    seed_everything(SEED)
    train_ds = CompoundWordLMDataset(
        DATASET_DIR, split="train", max_length=TRAIN_ARGS["max_length"]
    )
    val_ds = CompoundWordLMDataset(
        DATASET_DIR, split="validation", max_length=TRAIN_ARGS["max_length"]
    )
    train_loader = DataLoader(
        train_ds,
        batch_size=TRAIN_ARGS["batch_size"],
        shuffle=True,
        collate_fn=collate_compound_word,
        num_workers=0,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=TRAIN_ARGS["batch_size"],
        shuffle=False,
        collate_fn=collate_compound_word,
        num_workers=0,
    )

    cfg = OmegaConf.create({"model": MODEL_CFG})
    model = build_project_foundation_model_v2(cfg, pad_id=0)

    from models.project_foundation import count_parameters
    params = count_parameters(model)

    ckpt_dir = run_dir / "checkpoints"
    checkpoint = CheckpointManager(
        directory=ckpt_dir,
        filename_pattern="pfm-v2-epoch-{epoch:04d}",
        save_last=True,
    )
    best_tracker = BestMetricTracker(ckpt_dir, custom_metric="top_1_accuracy")
    logger = TrainLogger(run_dir / "logs", tensorboard=False)

    trainer = CompoundWordTrainer(
        model=model,
        train_loader=train_loader,
        val_loader=val_loader,
        logger=logger,
        checkpoint=checkpoint,
        best_tracker=best_tracker,
        config=CompoundWordTrainerConfig(
            max_epochs=epochs,
            lr=TRAIN_ARGS["lr"],
            weight_decay=TRAIN_ARGS["weight_decay"],
            grad_clip=TRAIN_ARGS["grad_clip"],
            warmup_steps=TRAIN_ARGS["warmup_steps"],
            early_stopping_patience=TRAIN_ARGS["early_stopping_patience"],
            device=device,
            log_every_n_steps=10,
        ),
    )

    t0 = time.perf_counter()
    result = trainer.fit()
    train_seconds = time.perf_counter() - t0
    logger.close()

    meta = {
        "experimentId": EXPERIMENT_ID,
        "representation": "compound_word",
        "seed": SEED,
        "tokenizerVersion": TOKENIZER_VERSION,
        "fieldVocabSizes": FIELD_VOCAB_SIZES,
        "model": MODEL_CFG,
        "trainingArguments": {**TRAIN_ARGS, "max_epochs": epochs, "device": device},
        "params": params,
        "trainResult": {k: result.get(k) for k in ("stopped_epoch", "best")},
        "trainSeconds": round(train_seconds, 1),
    }

    # Enrich checkpoints
    for name in (
        "last.pt",
        "best_validation_loss.pt",
        "best_top_1_accuracy.pt",
        "best_custom_top_1_accuracy.pt",
    ):
        path = ckpt_dir / name
        if not path.is_file():
            continue
        payload = torch.load(path, map_location="cpu", weights_only=False)
        if isinstance(payload, dict):
            payload["metadata"] = {**(payload.get("metadata") or {}), **meta}
            torch.save(payload, path)

    (run_dir / "model_config.json").write_text(
        json.dumps(MODEL_CFG, indent=2) + "\n", encoding="utf-8"
    )
    (run_dir / "training_arguments.json").write_text(
        json.dumps({**TRAIN_ARGS, "max_epochs": epochs, "device": device}, indent=2)
        + "\n",
        encoding="utf-8",
    )
    (run_dir / "train_result.json").write_text(
        json.dumps({"result": result, "params": params, "meta": meta}, indent=2, default=str)
        + "\n",
        encoding="utf-8",
    )
    return meta


def _eval_checkpoint(
    *,
    label: str,
    checkpoint: Path,
    out_dir: Path,
    device: str,
) -> dict[str, Any]:
    """Generate benchmark projects from a v2 checkpoint and score them."""
    projects_dir = out_dir / "projects"
    midi_dir = out_dir / "midi"
    projects_dir.mkdir(parents=True, exist_ok=True)
    midi_dir.mkdir(parents=True, exist_ok=True)

    # Load model
    payload = torch.load(str(checkpoint), map_location="cpu", weights_only=False)
    state = payload.get("model_state", payload)
    cfg = OmegaConf.create({"model": MODEL_CFG})
    model = build_project_foundation_model_v2(cfg, pad_id=0)
    model.load_state_dict(state, strict=False)
    model.to(device)
    model.eval()

    rows: list[dict[str, Any]] = []

    for case in BENCHMARK_PROMPTS:
        plan = case["plan"]
        req = production_plan_to_request(plan)
        ctrl = torch.tensor(request_to_control_vector(req), dtype=torch.float32)

        # Generate melody via v2 model
        steps = model.sample_melody_events_v2(
            control=ctrl,
            n_notes=max(24, plan.get("bars", 8) * 4),
            temperature=1.0,
        )
        melody_notes = decode_compound_steps(steps)

        # Use standard assemble with model notes
        from generation.melody_decode import encode_melody_event_type_ids
        melody_type_ids = encode_melody_event_type_ids(melody_notes) if melody_notes else None

        doc = generate_project(
            req,
            production_plan=plan,
            melody_type_ids=melody_type_ids,
            device=device,
        )

        metrics = score_arrangement(doc)
        mfa_analysis = analyze_document(
            doc, project_id=str(case["id"]), meta={"prompt": case["prompt"]}
        )
        mfa = mfa_analysis.metrics
        flags_str = str(mfa.get("failureFlags") or "")
        flags = [f for f in flags_str.split("|") if f]

        pf = (doc.get("extensions") or {}).get("projectFoundation") or {}
        ownership = pf.get("ownership") or {}

        def _pitch_entropy(doc: dict) -> float:
            notes = lead_melody_notes(doc)
            if not notes:
                return 0.0
            counts = Counter(n.pitch for n in notes)
            total = sum(counts.values())
            ent = 0.0
            for c in counts.values():
                p = c / total
                ent -= p * math.log2(p)
            return round(ent, 4)

        entry = {
            "id": case["id"],
            "prompt": case["prompt"],
            "arrangementScore": metrics.get("arrangementScore"),
            "motifReuse": metrics.get("motifReuse"),
            "meanPhraseLengthBeats": mfa.get("meanPhraseLengthBeats"),
            "melodyEntropy": _pitch_entropy(doc),
            "keepable": not any(
                f in {"wall_of_sound", "static_harmony", "no_notes", "empty_lead", "corrupt"}
                for f in flags
            ),
            "ownershipOverallPct": ownership.get("overallPct"),
            "failureFlags": flags,
        }
        rows.append(entry)

        (projects_dir / f"{case['id']}.json").write_text(
            json.dumps({"label": label, "metrics": entry, "document": doc}, indent=2) + "\n",
            encoding="utf-8",
        )
        write_corpus_midi(doc, midi_dir / f"{case['id']}.mid")

    n = max(1, len(rows))
    summary = {
        "label": label,
        "checkpoint": str(checkpoint),
        "representation": "compound_word",
        "prompts": rows,
        "averages": {
            "keep_rate": round(sum(1 for r in rows if r["keepable"]) / n, 4),
            "average_phrase_length": round(
                sum(float(r["meanPhraseLengthBeats"] or 0) for r in rows) / n, 4
            ),
            "melody_entropy": round(
                sum(float(r["melodyEntropy"] or 0) for r in rows) / n, 4
            ),
            "arrangement_score": round(
                sum(float(r["arrangementScore"] or 0) for r in rows) / n, 2
            ),
        },
    }
    (out_dir / "eval_summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    return summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Experiment 004 — PFM v2 Compound Word")
    parser.add_argument("--skip-train", action="store_true")
    parser.add_argument("--run-dir", type=Path, default=None)
    parser.add_argument("--epochs", type=int, default=TRAIN_ARGS["max_epochs"])
    parser.add_argument("--device", default=None)
    args = parser.parse_args(argv)

    device = _pick_device(args.device)
    corpus_report = _require_corpus_gate()

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    run_dir = args.run_dir or (
        ROOT / "outputs" / "experiments" / EXPERIMENT_ID / ts
    )
    run_dir.mkdir(parents=True, exist_ok=True)

    print(f"[exp004] run_dir={run_dir}")
    print(f"[exp004] device={device} seed={SEED} representation=compound_word")

    densify_info = _densify_and_gate(run_dir)
    print(
        f"[exp004] densify corpusHash={densify_info['corpusHash'][:16]}… "
        f"stats={json.dumps(densify_info['statistics'], indent=None)}"
    )

    train_meta = None
    if args.skip_train:
        ckpt = run_dir / "checkpoints" / "best_validation_loss.pt"
        if not ckpt.is_file():
            ckpt = run_dir / "checkpoints" / "last.pt"
        if not ckpt.is_file():
            raise SystemExit(f"--skip-train requires checkpoint under {run_dir}/checkpoints")
    else:
        train_meta = _train(run_dir, device=device, epochs=args.epochs)
        ckpt = run_dir / "checkpoints" / "best_validation_loss.pt"
        if not ckpt.is_file():
            ckpt = run_dir / "checkpoints" / "last.pt"

    print("[exp004] evaluating PFM v2 checkpoint…")
    after = _eval_checkpoint(
        label="exp004_compound_word",
        checkpoint=ckpt,
        out_dir=run_dir / "eval",
        device=device,
    )

    (run_dir / "eval_summary.json").write_text(
        json.dumps(after, indent=2) + "\n", encoding="utf-8"
    )
    print(f"[exp004] Results:")
    print(json.dumps(after["averages"], indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
