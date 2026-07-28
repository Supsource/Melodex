#!/usr/bin/env python3
"""
Experiment 002 — Longer Musical Context

Hypothesis: Exp001 regressed phrase length / melody entropy because training
windows (256 tokens) were too short for complete musical ideas.

Change ONLY sequence/window length (256 → 512, matching model max_seq_len).
Keep identical: architecture, optimizer, LR, tokenizer, POP909 source corpus.

Compare against Experiment 001 (not smoke).

Usage:
  cd training && . .venv/bin/activate
  python -m experiments.exp002_longer_context
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import torch
from omegaconf import OmegaConf
from torch.utils.data import DataLoader

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from benchmarks.producer_brain_benchmark import BENCHMARK_PROMPTS
from datasets.project_lm_dataset import ProjectLMDataset, collate_project_lm
from evaluation.tracking import BestMetricTracker
from experiments import exp001_pop909_baseline as exp001
from models.project_foundation import (
    build_project_foundation_model,
    count_parameters,
)
from tools.densify_melody_training import TOKENIZER_VERSION, densify_documents
from tools.build_phrase_vocabulary import _load_documents
from tools import melody_dataset_report as mdr
from training.checkpoint import CheckpointManager
from training.logging import TrainLogger
from training.project_foundation_trainer import (
    ProjectFoundationTrainer,
    ProjectFoundationTrainerConfig,
)
from training.seed import seed_everything

EXPERIMENT_ID = "exp002_longer_context"
SEED = exp001.SEED
# Identical model / optimizer / LR / tokenizer / corpus — only window length changes
MODEL_CFG = dict(exp001.MODEL_CFG)
CONTEXT_LENGTH = 512  # was 256 in Exp001; equals model max_seq_len
TRAIN_ARGS = {
    **exp001.TRAIN_ARGS,
    "max_length": CONTEXT_LENGTH,
}

CORPUS_DOCS = exp001.CORPUS_DOCS
# Parallel densify artifact (same POP909 docs, longer windows) — does not overwrite Exp001
DATASET_DIR = ROOT / "outputs" / "datasets" / "melody_events_pop909_ctx512"
DATASET_JSON = DATASET_DIR / "dataset.json"

EXP001_ROOT = ROOT / "outputs" / "experiments" / "exp001_pop909_baseline"


def _latest_exp001_run() -> Path:
    if not EXP001_ROOT.is_dir():
        raise SystemExit(f"Missing Exp001 runs under {EXP001_ROOT}")
    runs = sorted(
        [p for p in EXP001_ROOT.iterdir() if p.is_dir()],
        key=lambda p: p.name,
    )
    if not runs:
        raise SystemExit("No Exp001 run directories found")
    return runs[-1]


def _resolve_exp001_checkpoint(run: Path) -> Path:
    for name in ("best_validation_loss.pt", "last.pt"):
        path = run / "checkpoints" / name
        if path.is_file():
            return path
    raise SystemExit(f"No Exp001 checkpoint under {run / 'checkpoints'}")


def _densify_and_gate(out_dir: Path) -> dict[str, Any]:
    docs = _load_documents(CORPUS_DOCS)
    artifact = densify_documents(
        docs,
        max_length=CONTEXT_LENGTH,
        stride=CONTEXT_LENGTH // 2,
        dataset_id="melody_events.pop909.exp002_ctx512",
        source_path=str(CORPUS_DOCS),
    )
    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    DATASET_JSON.write_text(json.dumps(artifact, indent=2) + "\n", encoding="utf-8")
    (DATASET_DIR / "manifest.json").write_text(
        json.dumps(artifact["manifest"], indent=2) + "\n", encoding="utf-8"
    )
    (DATASET_DIR / "vocabulary.json").write_text(
        json.dumps(artifact["vocabularyManifest"], indent=2) + "\n", encoding="utf-8"
    )
    shards_dir = DATASET_DIR / "shards"
    if shards_dir.exists():
        shutil.rmtree(shards_dir)
    shards_dir.mkdir(parents=True, exist_ok=True)
    for shard in artifact["shards"]:
        (shards_dir / f"{shard['id']}.json").write_text(
            json.dumps(shard, indent=2) + "\n", encoding="utf-8"
        )

    report_dir = DATASET_DIR / "report"
    rc = mdr.main(
        [
            "--dataset",
            str(DATASET_JSON),
            "--source-docs",
            str(CORPUS_DOCS),
            "--out",
            str(report_dir),
        ]
    )
    validation_path = report_dir / "validation.json"
    validation = json.loads(validation_path.read_text(encoding="utf-8"))
    if rc != 0 or not validation.get("passed"):
        raise SystemExit(
            f"Dataset validation failed (rc={rc}): {validation.get('failures')}"
        )

    shutil.copy2(DATASET_JSON, out_dir / "dataset.json")
    shutil.copy2(validation_path, out_dir / "dataset_validation.json")
    return {
        "artifact": artifact,
        "validation": validation,
        "corpusHash": artifact["manifest"]["corpusHash"],
        "tokenizerVersion": TOKENIZER_VERSION,
        "contextLength": CONTEXT_LENGTH,
        "sequenceCount": artifact["manifest"]["statistics"]["sequenceCount"],
    }


def _train(run_dir: Path, device: str, epochs: int) -> dict[str, Any]:
    seed_everything(SEED)
    train_ds = ProjectLMDataset(
        DATASET_DIR, split="train", max_length=CONTEXT_LENGTH
    )
    val_ds = ProjectLMDataset(
        DATASET_DIR, split="validation", max_length=CONTEXT_LENGTH
    )
    # Same batch size as Exp001; longer seq may need more memory
    batch_size = TRAIN_ARGS["batch_size"]
    train_loader = DataLoader(
        train_ds,
        batch_size=batch_size,
        shuffle=True,
        collate_fn=collate_project_lm,
        num_workers=0,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=batch_size,
        shuffle=False,
        collate_fn=collate_project_lm,
        num_workers=0,
    )

    cfg = OmegaConf.create({"model": MODEL_CFG})
    model = build_project_foundation_model(
        cfg, vocab_size=train_ds.vocab_size, pad_id=train_ds.pad_id
    )
    params = count_parameters(model)

    ckpt_dir = run_dir / "checkpoints"
    checkpoint = CheckpointManager(
        directory=ckpt_dir,
        filename_pattern="pfm-epoch-{epoch:04d}",
        save_last=True,
    )
    best_tracker = BestMetricTracker(ckpt_dir, custom_metric="top_1_accuracy")
    logger = TrainLogger(run_dir / "logs", tensorboard=False)

    trainer = ProjectFoundationTrainer(
        model=model,
        train_loader=train_loader,
        val_loader=val_loader,
        logger=logger,
        checkpoint=checkpoint,
        best_tracker=best_tracker,
        config=ProjectFoundationTrainerConfig(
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
        "baselineExperiment": "exp001_pop909_baseline",
        "seed": SEED,
        "tokenizerVersion": TOKENIZER_VERSION,
        "vocab_size": train_ds.vocab_size,
        "pad_id": train_ds.pad_id,
        "model": MODEL_CFG,
        "trainingArguments": {
            **TRAIN_ARGS,
            "max_epochs": epochs,
            "device": device,
            "changedFromExp001": {"max_length": {"from": 256, "to": CONTEXT_LENGTH}},
        },
        "params": params,
        "trainResult": {k: result.get(k) for k in ("stopped_epoch", "best")},
        "trainSeconds": round(train_seconds, 1),
    }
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
        json.dumps(meta["trainingArguments"], indent=2) + "\n", encoding="utf-8"
    )
    (run_dir / "project_foundation_meta.json").write_text(
        json.dumps(
            {
                "vocab_size": train_ds.vocab_size,
                "pad_id": train_ds.pad_id,
                "model": MODEL_CFG,
                "tokenizerVersion": TOKENIZER_VERSION,
                "seed": SEED,
                "max_length": CONTEXT_LENGTH,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    (run_dir / "train_result.json").write_text(
        json.dumps({"result": result, "params": params, "meta": meta}, indent=2, default=str)
        + "\n",
        encoding="utf-8",
    )
    return meta


def _eval_with_timing(
    *,
    label: str,
    checkpoint: Path,
    meta_fallback: Path | None,
    out_dir: Path,
    device: str,
) -> dict[str, Any]:
    """Same as Exp001 eval, plus mean inferenceMs."""
    summary = exp001._eval_checkpoint(
        label=label,
        checkpoint=checkpoint,
        meta_fallback=meta_fallback,
        out_dir=out_dir,
        device=device,
    )
    # Re-time inference on the same prompts for a clean speed metric
    model, _, _ = exp001._load_model(checkpoint, meta_fallback, device)
    from generation import generate_project
    from generation.production_plan import production_plan_to_request

    times: list[float] = []
    for case in BENCHMARK_PROMPTS:
        t0 = time.perf_counter()
        generate_project(
            production_plan_to_request(case["plan"]),
            model=model,
            production_plan=case["plan"],
            device=device,
        )
        times.append((time.perf_counter() - t0) * 1000.0)

    mean_ms = round(sum(times) / max(1, len(times)), 1)
    summary["averages"]["inference_ms_mean"] = mean_ms
    summary["inferenceMsPerPrompt"] = {
        case["id"]: round(t, 1) for case, t in zip(BENCHMARK_PROMPTS, times)
    }
    (out_dir / "eval_summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    return summary


def _write_report(
    run_dir: Path,
    *,
    densify_info: dict[str, Any],
    train_meta: dict[str, Any] | None,
    before: dict[str, Any],
    after: dict[str, Any],
    exp001_run: Path,
) -> Path:
    ba = before["averages"]
    aa = after["averages"]

    improved: list[str] = []
    regressed: list[str] = []

    def dlt(key: str) -> float | None:
        return exp001._delta(aa.get(key), ba.get(key))

    primary = [
        ("average_phrase_length", "avg phrase length", True),
        ("no_motif_repeat", "no_motif_repeat", False),
        ("melody_entropy", "melody entropy", True),
        ("keep_rate", "keep rate", True),
    ]
    for key, name, higher_better in primary:
        delta = dlt(key)
        if delta is None:
            continue
        line = f"{name}: {ba.get(key)} → {aa.get(key)} (Δ {delta:+})"
        if higher_better:
            if delta > 0:
                improved.append(line)
            elif delta < 0:
                regressed.append(line)
        else:
            if delta < 0:
                improved.append(line)
            elif delta > 0:
                regressed.append(line)

    for key, name, higher_better in (
        ("wall_of_sound", "wall_of_sound", False),
        ("ownership_overall_pct", "ownership %", True),
        ("inference_ms_mean", "inference ms (mean)", False),
    ):
        delta = dlt(key)
        if delta is None:
            continue
        line = f"{name}: {ba.get(key)} → {aa.get(key)} (Δ {delta:+})"
        if higher_better:
            if delta > 0:
                improved.append(line)
            elif delta < 0:
                regressed.append(line)
        else:
            if delta < 0:
                improved.append(line)
            elif delta > 0:
                regressed.append(line)

    phrase_up = (dlt("average_phrase_length") or 0) > 0
    entropy_up = (dlt("melody_entropy") or 0) > 0
    motif_down = (dlt("no_motif_repeat") or 0) < 0
    if phrase_up and (entropy_up or motif_down):
        verdict = (
            "**Supported.** Longer context improved primary musical-idea metrics "
            "(phrase length and/or motif/entropy)."
        )
    elif phrase_up or entropy_up or motif_down:
        verdict = (
            "**Partially supported.** Some primary metrics moved in the hypothesized "
            "direction; others did not. Longer windows are not a full fix by themselves."
        )
    else:
        verdict = (
            "**Not supported** on this run. Doubling window length to 512 did not "
            "clearly improve phrase length / entropy / motif repeat vs Exp001. "
            "Bottleneck may be generation sampling length, assemble rewrite, or "
            "onset clamping — not only train context."
        )

    lines = [
        "# Experiment 002 — Longer Musical Context",
        "",
        f"- runDir: `{run_dir}`",
        f"- generatedAt: {datetime.now(timezone.utc).isoformat()}",
        f"- baseline (Exp001): `{exp001_run}`",
        f"- seed: `{SEED}` (identical to Exp001)",
        f"- tokenizerVersion: `{TOKENIZER_VERSION}`",
        f"- model: identical to Exp001 (`d_model=256`, 6 layers, …)",
        f"- **only change:** `max_length` / densify window **256 → {CONTEXT_LENGTH}**",
        f"- corpusHash: `{densify_info.get('corpusHash')}`",
        f"- densified sequences: {densify_info.get('sequenceCount')}",
        "",
        "## Hypothesis",
        "",
        "Exp001 phrase-length / melody-entropy regression came from training windows "
        "too short to learn complete musical ideas.",
        "",
        "## Verdict",
        "",
        verdict,
        "",
        "## Primary metrics (Exp001 → Exp002)",
        "",
        "| Metric | Exp001 (before) | Exp002 (after) | Δ |",
        "|--------|-----------------|----------------|---|",
    ]
    for key, label in (
        ("average_phrase_length", "avg phrase length"),
        ("no_motif_repeat", "no_motif_repeat"),
        ("melody_entropy", "melody entropy"),
        ("keep_rate", "keep rate"),
    ):
        lines.append(
            f"| {label} | {ba.get(key)} | {aa.get(key)} | {dlt(key)} |"
        )

    lines += [
        "",
        "## Secondary",
        "",
        "| Metric | Exp001 | Exp002 | Δ |",
        "|--------|--------|--------|---|",
    ]
    for key, label in (
        ("wall_of_sound", "wall_of_sound"),
        ("ownership_overall_pct", "ownership %"),
        ("inference_ms_mean", "inference ms (mean)"),
    ):
        lines.append(
            f"| {label} | {ba.get(key)} | {aa.get(key)} | {dlt(key)} |"
        )

    lines += [
        "",
        "## What improved",
        "",
    ]
    lines += [f"- {x}" for x in improved] or ["- (none on tracked metrics)"]
    lines += [
        "",
        "## What regressed",
        "",
    ]
    lines += [f"- {x}" for x in regressed] or ["- (none on tracked metrics)"]
    lines += [
        "",
        "## Artifacts",
        "",
        "- before (Exp001) MIDIs: `before/midi/`",
        "- after (Exp002) MIDIs: `after/midi/`",
        "- `comparison.json`, `before/eval_summary.json`, `after/eval_summary.json`",
        "- checkpoint: `checkpoints/best_validation_loss.pt`",
        "",
        "## Training",
        "",
    ]
    if train_meta:
        lines += [
            f"- device: `{train_meta.get('trainingArguments', {}).get('device')}`",
            f"- epochs stopped: `{train_meta.get('trainResult', {}).get('stopped_epoch')}`",
            f"- trainSeconds: `{train_meta.get('trainSeconds')}`",
            f"- params: `{json.dumps(train_meta.get('params'))}`",
            "",
        ]
    else:
        lines += ["- (training skipped)", ""]

    lines += [
        "## Listener notes",
        "",
        "- A/B the same prompt ids in `before/midi` vs `after/midi`.",
        "- Expect longer, more coherent leads if the hypothesis holds.",
        "- Arrangement beds are still recipe-driven; ownership % is the model-authored share.",
        "",
    ]

    path = run_dir / "TRAINING_REPORT.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Experiment 002 — Longer Musical Context")
    parser.add_argument("--skip-train", action="store_true")
    parser.add_argument("--run-dir", type=Path, default=None)
    parser.add_argument("--epochs", type=int, default=TRAIN_ARGS["max_epochs"])
    parser.add_argument("--device", default=None)
    parser.add_argument(
        "--exp001-run",
        type=Path,
        default=None,
        help="Exp001 run dir to compare against (default: latest)",
    )
    args = parser.parse_args(argv)

    device = exp001._pick_device(args.device)
    corpus_report = exp001._require_corpus_gate()
    exp001_run = args.exp001_run or _latest_exp001_run()
    exp001_ckpt = _resolve_exp001_checkpoint(exp001_run)

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    run_dir = args.run_dir or (
        ROOT / "outputs" / "experiments" / EXPERIMENT_ID / ts
    )
    run_dir.mkdir(parents=True, exist_ok=True)

    print(f"[exp002] run_dir={run_dir}")
    print(f"[exp002] vs Exp001={exp001_run}")
    print(f"[exp002] device={device} context={CONTEXT_LENGTH} (was 256)")

    densify_info = _densify_and_gate(run_dir)
    print(
        f"[exp002] densify sequences={densify_info['sequenceCount']} "
        f"corpusHash={densify_info['corpusHash'][:16]}…"
    )

    (run_dir / "experiment_meta.json").write_text(
        json.dumps(
            {
                "experimentId": EXPERIMENT_ID,
                "comparesTo": str(exp001_run),
                "seed": SEED,
                "tokenizerVersion": TOKENIZER_VERSION,
                "corpusHash": densify_info["corpusHash"],
                "corpusValidation": {
                    "passed": corpus_report.get("passed"),
                    "uniqueSongs": corpus_report.get("uniqueSongs"),
                },
                "model": MODEL_CFG,
                "trainingArguments": {**TRAIN_ARGS, "max_epochs": args.epochs},
                "changedFromExp001": {
                    "max_length": {"from": 256, "to": CONTEXT_LENGTH},
                    "densifyDatasetDir": str(DATASET_DIR),
                },
                "unchanged": [
                    "model architecture",
                    "optimizer (AdamW)",
                    "learning rate",
                    "tokenizer",
                    "POP909 corpus documents",
                    "seed",
                    "epochs/patience/batch_size defaults",
                ],
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    train_meta = None
    if args.skip_train:
        ckpt = run_dir / "checkpoints" / "best_validation_loss.pt"
        if not ckpt.is_file():
            ckpt = run_dir / "checkpoints" / "last.pt"
        if not ckpt.is_file():
            raise SystemExit("--skip-train requires checkpoints under run dir")
    else:
        train_meta = _train(run_dir, device=device, epochs=args.epochs)
        ckpt = run_dir / "checkpoints" / "best_validation_loss.pt"
        if not ckpt.is_file():
            ckpt = run_dir / "checkpoints" / "last.pt"

    print("[exp002] evaluating Exp001 (before)…")
    before = _eval_with_timing(
        label="exp001_baseline",
        checkpoint=exp001_ckpt,
        meta_fallback=exp001_run / "project_foundation_meta.json",
        out_dir=run_dir / "before",
        device=device,
    )
    print("[exp002] evaluating Exp002 (after)…")
    after = _eval_with_timing(
        label="exp002_ctx512",
        checkpoint=ckpt,
        meta_fallback=run_dir / "project_foundation_meta.json",
        out_dir=run_dir / "after",
        device=device,
    )

    comparison = {
        "beforeExp001": before["averages"],
        "afterExp002": after["averages"],
        "delta": {
            k: exp001._delta(after["averages"].get(k), before["averages"].get(k))
            for k in set(before["averages"]) | set(after["averages"])
        },
        "contextLength": {"exp001": 256, "exp002": CONTEXT_LENGTH},
    }
    (run_dir / "comparison.json").write_text(
        json.dumps(comparison, indent=2) + "\n", encoding="utf-8"
    )

    report = _write_report(
        run_dir,
        densify_info=densify_info,
        train_meta=train_meta,
        before=before,
        after=after,
        exp001_run=exp001_run,
    )
    print(f"[exp002] TRAINING_REPORT → {report}")
    print(json.dumps(comparison, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
