#!/usr/bin/env python3
"""
Experiment 004 — Relative-onset melody codec

Retrain PFM on POP909 with delta onset encoding (tokenizer 2.0.0-relative-onset)
so motif returns beyond ~8 bars are representable. Compare against Exp001 absolute-onset
baseline checkpoint.

Usage:
  cd training && . .venv/bin/activate
  python -m experiments.exp004_relative_onset

Options:
  --skip-train     Reuse an existing run dir (must contain checkpoints/)
  --epochs N       Override max epochs (default 6)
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
from datasets.project_lm_dataset import ProjectLMDataset, collate_project_lm
from evaluation.arrangement_metrics import score_arrangement
from evaluation.tracking import BestMetricTracker
from generation import generate_project
from generation.corpus_to_midi import write_corpus_midi
from generation.production_plan import production_plan_to_request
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

EXPERIMENT_ID = "exp004_relative_onset"
SEED = 42
CORPUS_DIR = ROOT / "outputs" / "corpus" / "real"
CORPUS_DOCS = CORPUS_DIR / "documents"
CORPUS_VALIDATION = CORPUS_DIR / "report" / "validation.json"
DATASET_DIR = ROOT / "outputs" / "datasets" / "melody_events_pop909_rel_onset"
DATASET_JSON = DATASET_DIR / "dataset.json"
# Compare against Exp001 (absolute onset), not smoke
BASELINE_CKPT = (
    ROOT
    / "outputs"
    / "experiments"
    / "exp001_pop909_baseline"
    / "20260725T143320Z"
    / "checkpoints"
    / "best_validation_loss.pt"
)
BASELINE_META = (
    ROOT
    / "outputs"
    / "experiments"
    / "exp001_pop909_baseline"
    / "20260725T143320Z"
    / "project_foundation_meta.json"
)
# Fallback to released pack
RELEASED_CKPT = (
    ROOT
    / "outputs"
    / "project_foundation"
    / "released"
    / "checkpoints"
    / "best_validation_loss.pt"
)
SMOKE_CKPT = (
    ROOT / "fixtures" / "project_foundation_smoke" / "checkpoints" / "last.pt"
)
SMOKE_META = (
    ROOT / "fixtures" / "project_foundation_smoke" / "project_foundation_meta.json"
)

MODEL_CFG = {
    "name": "project_foundation",
    "d_model": 256,
    "n_heads": 8,
    "n_layers": 6,
    "dim_feedforward": 1024,
    "dropout": 0.1,
    "max_seq_len": 512,
    "control_dim": 32,
}

TRAIN_ARGS = {
    "max_epochs": 6,
    "lr": 3.0e-4,
    "weight_decay": 0.01,
    "warmup_steps": 50,
    "early_stopping_patience": 3,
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


def _corpus_manifest_hash() -> str:
    manifest_path = CORPUS_DIR / "manifest.json"
    if manifest_path.is_file():
        raw = manifest_path.read_bytes()
        return hashlib.sha256(raw).hexdigest()
    # Fallback: hash document filenames
    h = hashlib.sha256()
    for p in sorted(CORPUS_DOCS.glob("*.json")):
        h.update(p.name.encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()


def _densify_and_gate(out_dir: Path) -> dict[str, Any]:
    docs = _load_documents(CORPUS_DOCS)
    artifact = densify_documents(
        docs,
        max_length=TRAIN_ARGS["max_length"],
        stride=TRAIN_ARGS["max_length"] // 2,
        dataset_id="melody_events.pop909.exp004.rel_onset",
        source_path=str(CORPUS_DOCS),
    )
    DATASET_DIR.mkdir(parents=True, exist_ok=True)
    DATASET_JSON.write_text(json.dumps(artifact, indent=2) + "\n", encoding="utf-8")
    # Also write builder-style dir layout for hydra loaders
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
    if not validation_path.is_file():
        raise SystemExit("melody_dataset_report did not write validation.json")
    validation = json.loads(validation_path.read_text(encoding="utf-8"))
    if rc != 0 or not validation.get("passed"):
        raise SystemExit(
            f"Dataset validation failed (rc={rc}): {validation.get('failures')}. "
            "Do not train."
        )

    shutil.copy2(DATASET_JSON, out_dir / "dataset.json")
    shutil.copy2(validation_path, out_dir / "dataset_validation.json")
    return {
        "artifact": artifact,
        "validation": validation,
        "corpusHash": artifact["manifest"]["corpusHash"],
        "tokenizerVersion": TOKENIZER_VERSION,
    }


def _train(run_dir: Path, device: str, epochs: int) -> dict[str, Any]:
    seed_everything(SEED)
    train_ds = ProjectLMDataset(
        DATASET_DIR, split="train", max_length=TRAIN_ARGS["max_length"]
    )
    val_ds = ProjectLMDataset(
        DATASET_DIR, split="validation", max_length=TRAIN_ARGS["max_length"]
    )
    train_loader = DataLoader(
        train_ds,
        batch_size=TRAIN_ARGS["batch_size"],
        shuffle=True,
        collate_fn=collate_project_lm,
        num_workers=0,
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=TRAIN_ARGS["batch_size"],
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

    # Enrich best/last checkpoints with full experiment metadata
    meta = {
        "experimentId": EXPERIMENT_ID,
        "seed": SEED,
        "tokenizerVersion": TOKENIZER_VERSION,
        "vocab_size": train_ds.vocab_size,
        "pad_id": train_ds.pad_id,
        "model": MODEL_CFG,
        "trainingArguments": {**TRAIN_ARGS, "max_epochs": epochs, "device": device},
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
        json.dumps({**TRAIN_ARGS, "max_epochs": epochs, "device": device}, indent=2)
        + "\n",
        encoding="utf-8",
    )
    (run_dir / "project_foundation_meta.json").write_text(
        json.dumps(
            {
                "vocab_size": train_ds.vocab_size,
                "pad_id": train_ds.pad_id,
                "model": MODEL_CFG,
                "tokenizerVersion": TOKENIZER_VERSION,
                "seed": SEED,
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


def _load_model(checkpoint: Path, meta_fallback: Path | None, device: str):
    payload = torch.load(str(checkpoint), map_location="cpu", weights_only=False)
    state = payload.get("model_state", payload)
    meta = payload.get("metadata") if isinstance(payload, dict) else {}
    model_cfg = dict(MODEL_CFG)
    if isinstance(meta, dict) and isinstance(meta.get("model"), dict):
        model_cfg.update(meta["model"])
    elif meta_fallback and meta_fallback.is_file():
        fb = json.loads(meta_fallback.read_text(encoding="utf-8"))
        if isinstance(fb.get("model"), dict):
            model_cfg.update(fb["model"])
        if "vocab_size" in fb:
            vocab_size = int(fb["vocab_size"])
        else:
            vocab_size = 512
    else:
        vocab_size = 512

    emb = state.get("token_embed.weight") if isinstance(state, dict) else None
    if emb is not None and hasattr(emb, "shape"):
        vocab_size = int(emb.shape[0])
    elif isinstance(meta, dict) and "vocab_size" in meta:
        vocab_size = int(meta["vocab_size"])

    cfg = OmegaConf.create({"model": model_cfg})
    model = build_project_foundation_model(cfg, vocab_size=vocab_size, pad_id=0)
    model.load_state_dict(state, strict=False)
    model.to(device)
    model.eval()
    return model, model_cfg, vocab_size


def _pitch_entropy(doc: dict[str, Any]) -> float:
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


def _keepable(flags: list[str]) -> bool:
    hard = {
        "wall_of_sound",
        "static_harmony",
        "no_notes",
        "empty_lead",
        "corrupt",
    }
    return not any(f in hard for f in flags)


def _eval_checkpoint(
    *,
    label: str,
    checkpoint: Path,
    meta_fallback: Path | None,
    out_dir: Path,
    device: str,
) -> dict[str, Any]:
    projects_dir = out_dir / "projects"
    midi_dir = out_dir / "midi"
    projects_dir.mkdir(parents=True, exist_ok=True)
    midi_dir.mkdir(parents=True, exist_ok=True)

    model, model_cfg, vocab_size = _load_model(checkpoint, meta_fallback, device)
    rows: list[dict[str, Any]] = []
    ownership_vals: list[float] = []

    for case in BENCHMARK_PROMPTS:
        plan = case["plan"]
        doc = generate_project(
            production_plan_to_request(plan),
            model=model,
            production_plan=plan,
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
        overall = ownership.get("overallPct")
        if isinstance(overall, (int, float)):
            ownership_vals.append(float(overall))

        pitch_ent = _pitch_entropy(doc)
        entry = {
            "id": case["id"],
            "prompt": case["prompt"],
            "validationScore": metrics.get("arrangementScore"),
            "arrangementScore": metrics.get("arrangementScore"),
            "motifReuse": metrics.get("motifReuse"),
            "wall_of_sound": int(
                "wall_of_sound" in flags or int(mfa.get("wallOfSound") or 0) == 1
            ),
            "static_harmony": int("static_harmony" in flags),
            "no_motif_repeat": int("no_motif_repeat" in flags),
            "meanPhraseLengthBeats": mfa.get("meanPhraseLengthBeats"),
            "melodyEntropy": pitch_ent,
            "intervalEntropy": mfa.get("intervalEntropy"),
            "keepable": _keepable(flags),
            "ownershipOverallPct": overall,
            "ownershipLeadPct": ownership.get("leadPct"),
            "failureFlags": flags,
            "documentId": doc.get("id"),
        }
        rows.append(entry)

        wrapper = {
            "label": label,
            "prompt": case["prompt"],
            "metrics": entry,
            "document": doc,
        }
        (projects_dir / f"{case['id']}.json").write_text(
            json.dumps(wrapper, indent=2) + "\n", encoding="utf-8"
        )
        write_corpus_midi(doc, midi_dir / f"{case['id']}.mid")

    n = max(1, len(rows))
    summary = {
        "label": label,
        "checkpoint": str(checkpoint),
        "model": model_cfg,
        "vocab_size": vocab_size,
        "prompts": rows,
        "averages": {
            "wall_of_sound": round(sum(r["wall_of_sound"] for r in rows) / n, 4),
            "static_harmony": round(sum(r["static_harmony"] for r in rows) / n, 4),
            "no_motif_repeat": round(sum(r["no_motif_repeat"] for r in rows) / n, 4),
            "keep_rate": round(sum(1 for r in rows if r["keepable"]) / n, 4),
            "average_phrase_length": round(
                sum(float(r["meanPhraseLengthBeats"] or 0) for r in rows) / n, 4
            ),
            "melody_entropy": round(
                sum(float(r["melodyEntropy"] or 0) for r in rows) / n, 4
            ),
            "ownership_overall_pct": round(
                sum(ownership_vals) / max(1, len(ownership_vals)), 2
            )
            if ownership_vals
            else None,
            "arrangement_score": round(
                sum(float(r["arrangementScore"] or 0) for r in rows) / n, 2
            ),
        },
    }
    (out_dir / "eval_summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )

    # Failure analyzer CSV over projects
    loaded = load_documents(list(iter_project_files(projects_dir)))
    analyzed_rows = [
        analysis_to_flat_row(
            analyze_document(doc, project_id=pid, meta=meta)
        )
        for pid, doc, meta in loaded
    ]
    write_analyses_csv(analyzed_rows, out_dir / "failure_metrics.csv")

    # Producer Brain-style report
    pb_report = {
        "schemaVersion": "1.0.0",
        "label": label,
        "checkpoint": str(checkpoint),
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "ownershipPct": summary["averages"]["ownership_overall_pct"],
        "averages": summary["averages"],
        "prompts": rows,
    }
    (out_dir / "producer_brain_report.json").write_text(
        json.dumps(pb_report, indent=2) + "\n", encoding="utf-8"
    )
    return summary


def _delta(after: float | None, before: float | None) -> float | None:
    if after is None or before is None:
        return None
    return round(after - before, 4)


def _write_training_report(
    run_dir: Path,
    *,
    corpus_report: dict[str, Any],
    densify_info: dict[str, Any],
    train_meta: dict[str, Any] | None,
    before: dict[str, Any],
    after: dict[str, Any],
) -> Path:
    ba = before["averages"]
    aa = after["averages"]

    # Lower is better for failure rates; higher for keep/entropy/phrase
    improved: list[str] = []
    regressed: list[str] = []

    def cmp_lower(name: str, key: str) -> None:
        d = _delta(aa.get(key), ba.get(key))
        if d is None:
            return
        line = f"{name}: {ba.get(key)} → {aa.get(key)} (Δ {d:+})"
        if d < 0:
            improved.append(line)
        elif d > 0:
            regressed.append(line)

    def cmp_higher(name: str, key: str) -> None:
        d = _delta(aa.get(key), ba.get(key))
        if d is None:
            return
        line = f"{name}: {ba.get(key)} → {aa.get(key)} (Δ {d:+})"
        if d > 0:
            improved.append(line)
        elif d < 0:
            regressed.append(line)

    for name, key in (
        ("wall_of_sound rate", "wall_of_sound"),
        ("static_harmony rate", "static_harmony"),
        ("no_motif_repeat rate", "no_motif_repeat"),
    ):
        cmp_lower(name, key)

    cmp_higher("keep rate", "keep_rate")
    cmp_higher("average phrase length (beats)", "average_phrase_length")
    cmp_higher("melody entropy", "melody_entropy")
    cmp_higher("arrangement score", "arrangement_score")

    lines = [
        f"# Experiment 004 — Relative-onset melody",
        "",
        f"- runDir: `{run_dir}`",
        f"- generatedAt: {datetime.now(timezone.utc).isoformat()}",
        f"- seed: `{SEED}`",
        f"- tokenizerVersion: `{TOKENIZER_VERSION}`",
        f"- onsetEncoding: `delta`",
        f"- corpusHash (densify): `{densify_info.get('corpusHash')}`",
        f"- corpusManifestHash: `{_corpus_manifest_hash()}`",
        f"- unique corpus songs (gate): {corpus_report.get('uniqueSongs')}",
        "",
        "## Artifacts",
        "",
        f"- model config: `model_config.json`",
        f"- training arguments: `training_arguments.json`",
        f"- checkpoint: `checkpoints/best_validation_loss.pt` (and `last.pt`)",
        f"- before (Exp001 absolute) MIDIs: `before/midi/`",
        f"- after (relative onset) MIDIs: `after/midi/`",
        f"- failure analyzer: `before/failure_metrics.csv`, `after/failure_metrics.csv`",
        f"- producer brain reports: `*/producer_brain_report.json`",
        "",
        "## Training",
        "",
    ]
    if train_meta:
        lines += [
            f"- device: `{train_meta.get('trainingArguments', {}).get('device')}`",
            f"- epochs stopped: `{train_meta.get('trainResult', {}).get('stopped_epoch')}`",
            f"- params: `{json.dumps(train_meta.get('params'))}`",
            f"- trainSeconds: `{train_meta.get('trainSeconds')}`",
            "",
        ]
    else:
        lines += ["- (training skipped — reused checkpoint)", ""]

    lines += [
        "## Metric comparison (Exp001 absolute → Exp004 relative onset)",
        "",
        "| Metric | Smoke (before) | POP909 (after) | Δ |",
        "|--------|----------------|----------------|---|",
    ]
    for key, label in (
        ("wall_of_sound", "wall_of_sound"),
        ("static_harmony", "static_harmony"),
        ("no_motif_repeat", "no_motif_repeat"),
        ("keep_rate", "keep rate"),
        ("average_phrase_length", "avg phrase length"),
        ("melody_entropy", "melody entropy"),
        ("ownership_overall_pct", "ownership %"),
        ("arrangement_score", "arrangement score"),
    ):
        b = ba.get(key)
        a = aa.get(key)
        d = _delta(a if isinstance(a, (int, float)) else None, b if isinstance(b, (int, float)) else None)
        lines.append(f"| {label} | {b} | {a} | {d if d is not None else '—'} |")

    lines += [
        "",
        "## What improved",
        "",
    ]
    lines += [f"- {x}" for x in improved] or ["- (no clear improvements on aggregate rates)"]
    lines += [
        "",
        "## What regressed",
        "",
    ]
    lines += [f"- {x}" for x in regressed] or ["- (no clear regressions on aggregate rates)"]
    lines += [
        "",
        "## What listeners should pay attention to",
        "",
        "- Compare `before/midi/*.mid` (Exp001 absolute onset) vs `after/midi/*.mid`.",
        "- Relative-delta onset should reduce onset-ceiling collapse on densified windows;",
        "  listen for longer phrase arcs and motif returns.",
        "- Arrangement beds still come from recipes; ownership % shows model vs template.",
        "- Install winning checkpoint: `python training/tools/install_pfm_checkpoint.py "
        "--src <run>/checkpoints/best_validation_loss.pt`",
        "",
        "## Per-prompt after (relative onset)",
        "",
    ]
    for r in after["prompts"]:
        lines.append(
            f"- **{r['id']}**: keepable={r['keepable']} "
            f"flags={r['failureFlags']} "
            f"phrase={r['meanPhraseLengthBeats']} "
            f"H(pitch)={r['melodyEntropy']} "
            f"own={r['ownershipOverallPct']}"
        )
    lines.append("")

    path = run_dir / "TRAINING_REPORT.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Experiment 004 — Relative-onset melody")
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
    print(f"[exp004] device={device} seed={SEED} tokenizer={TOKENIZER_VERSION}")

    densify_info = _densify_and_gate(run_dir)
    print(f"[exp004] densify corpusHash={densify_info['corpusHash'][:16]}…")

    # Quick onset-ceiling audit on densified windows
    ceil_id = 356 + 127  # ONSET_LO + 127
    onset_lo, onset_hi = 356, 483
    ceil_hits = 0
    onset_total = 0
    for shard in json.loads(DATASET_JSON.read_text(encoding="utf-8"))["shards"]:
        for seq in shard.get("sequences") or []:
            for tid in seq.get("typeIds") or []:
                if onset_lo <= int(tid) <= onset_hi:
                    onset_total += 1
                    if int(tid) == ceil_id:
                        ceil_hits += 1
    ceil_rate = round(ceil_hits / max(1, onset_total), 4)
    densify_info["onsetCeilingTokenRate"] = ceil_rate
    print(f"[exp004] densified onsetCeilingTokenRate={ceil_rate} (lower is better)")

    baseline_ckpt = BASELINE_CKPT if BASELINE_CKPT.is_file() else RELEASED_CKPT
    if not baseline_ckpt.is_file():
        baseline_ckpt = SMOKE_CKPT
    baseline_meta = BASELINE_META if BASELINE_META.is_file() else SMOKE_META

    (run_dir / "experiment_meta.json").write_text(
        json.dumps(
            {
                "experimentId": EXPERIMENT_ID,
                "seed": SEED,
                "tokenizerVersion": TOKENIZER_VERSION,
                "onsetEncoding": "delta",
                "corpusHash": densify_info["corpusHash"],
                "corpusManifestHash": _corpus_manifest_hash(),
                "onsetCeilingTokenRate": ceil_rate,
                "corpusValidation": {
                    "passed": corpus_report.get("passed"),
                    "uniqueSongs": corpus_report.get("uniqueSongs"),
                },
                "datasetValidation": densify_info["validation"].get("failures"),
                "model": MODEL_CFG,
                "trainingArguments": {**TRAIN_ARGS, "max_epochs": args.epochs},
                "baselineCheckpoint": str(baseline_ckpt),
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
            raise SystemExit(f"--skip-train requires checkpoint under {run_dir}/checkpoints")
    else:
        train_meta = _train(run_dir, device=device, epochs=args.epochs)
        ckpt = run_dir / "checkpoints" / "best_validation_loss.pt"
        if not ckpt.is_file():
            ckpt = run_dir / "checkpoints" / "last.pt"

    print("[exp004] evaluating Exp001 absolute baseline (before)…")
    before = _eval_checkpoint(
        label="exp001_absolute",
        checkpoint=baseline_ckpt,
        meta_fallback=baseline_meta,
        out_dir=run_dir / "before",
        device=device,
    )
    print("[exp004] evaluating relative-onset checkpoint (after)…")
    after = _eval_checkpoint(
        label="exp004_relative_onset",
        checkpoint=ckpt,
        meta_fallback=run_dir / "project_foundation_meta.json",
        out_dir=run_dir / "after",
        device=device,
    )

    comparison = {
        "before": before["averages"],
        "after": after["averages"],
        "onsetCeilingTokenRate": ceil_rate,
        "delta": {
            k: _delta(after["averages"].get(k), before["averages"].get(k))
            for k in after["averages"]
        },
    }
    (run_dir / "comparison.json").write_text(
        json.dumps(comparison, indent=2) + "\n", encoding="utf-8"
    )

    report_path = _write_training_report(
        run_dir,
        corpus_report=corpus_report,
        densify_info=densify_info,
        train_meta=train_meta,
        before=before,
        after=after,
    )
    print(f"[exp004] TRAINING_REPORT → {report_path}")
    print(json.dumps(comparison, indent=2))

    # Prefer Exp004 if motif/phrase improved or onset ceiling is low; else keep Exp001
    aa = after["averages"]
    ba = before["averages"]
    motif_improved = (aa.get("no_motif_repeat") or 1) < (ba.get("no_motif_repeat") or 1)
    phrase_improved = (aa.get("average_phrase_length") or 0) > (
        ba.get("average_phrase_length") or 0
    )
    winner = ckpt if (motif_improved or phrase_improved or ceil_rate < 0.5) else baseline_ckpt
    (run_dir / "winner.json").write_text(
        json.dumps(
            {
                "winner": str(winner),
                "reason": {
                    "motif_improved": motif_improved,
                    "phrase_improved": phrase_improved,
                    "onsetCeilingTokenRate": ceil_rate,
                },
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"[exp004] winner → {winner}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
