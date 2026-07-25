#!/usr/bin/env python3
"""
Project Foundation Model sidecar for Melodex Electron.

Reads JSON from stdin:
  { "productionPlan": {...}, "checkpoint"?: str, "vocab_size"?: int }

Writes JSON to stdout:
  { "ok": bool, "document"?: CorpusDocument, "metrics": {...}, "error"?: str }

Logs Producer Brain progress to stderr.
"""

from __future__ import annotations

import json
import sys
import time
import traceback
from pathlib import Path


def _log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def _count_notes(document: dict) -> int:
    n = 0
    for clip in document.get("clips") or []:
        content = clip.get("content") or {}
        if content.get("kind") == "midi":
            n += len(content.get("notes") or [])
    return n


def _resolve_training_root() -> Path:
    here = Path(__file__).resolve()
    # src/sidecars/projectFoundation/generate.py → repo/training
    repo = here.parents[3]
    training = repo / "training"
    if training.is_dir():
        return training
    # packaged: resources/sidecars/... may sit next to a bundled training copy
    alt = here.parents[1] / "training"
    return alt if alt.is_dir() else training


def main() -> int:
    raw = sys.stdin.read()
    try:
        payload = json.loads(raw) if raw.strip() else {}
    except json.JSONDecodeError as exc:
        json.dump({"ok": False, "error": f"invalid_json: {exc}", "metrics": {}}, sys.stdout)
        return 1

    plan = payload.get("productionPlan") or payload.get("production_plan")
    if not isinstance(plan, dict):
        json.dump(
            {"ok": False, "error": "missing_production_plan", "metrics": {}},
            sys.stdout,
        )
        return 1

    checkpoint = payload.get("checkpoint")
    vocab_size = int(payload.get("vocab_size") or 15000)
    device = str(payload.get("device") or "cpu")

    training_root = _resolve_training_root()
    sys.path.insert(0, str(training_root))

    t0 = time.perf_counter()
    model = None
    used_checkpoint = False

    try:
        _log("Loading Producer Brain...")
        if checkpoint and Path(checkpoint).is_file():
            _log(f"Loading model checkpoint: {checkpoint}")
            import torch
            from omegaconf import OmegaConf
            from models.project_foundation import build_project_foundation_model

            cfg = OmegaConf.create(
                {
                    "model": {
                        "d_model": 256,
                        "n_heads": 8,
                        "n_layers": 6,
                        "dim_feedforward": 1024,
                        "dropout": 0.1,
                        "max_seq_len": 512,
                        "control_dim": 32,
                    }
                }
            )
            model = build_project_foundation_model(
                cfg, vocab_size=vocab_size, pad_id=0
            )
            payload_ckpt = torch.load(
                checkpoint, map_location="cpu", weights_only=False
            )
            state = payload_ckpt.get("model_state", payload_ckpt)
            model.load_state_dict(state, strict=False)
            model.to(device)
            model.eval()
            used_checkpoint = True
        else:
            _log("No checkpoint — assembling from ProductionPlan scaffold.")

        _log("Running Project Foundation Model...")
        from generation import generate_project

        _log("Sampling...")
        document = generate_project(
            plan,
            model=model,
            production_plan=plan,
            device=device if model is not None else None,
        )
        inference_ms = int((time.perf_counter() - t0) * 1000)
        track_count = len(document.get("tracks") or [])
        clip_count = len(document.get("clips") or [])
        note_count = _count_notes(document)

        _log(f"Generated {track_count} tracks")
        _log(f"Generated {note_count} notes")
        _log(f"Generated {clip_count} clips")
        _log(f"Inference time: {inference_ms / 1000:.2f} s")

        metrics = {
            "inferenceMs": inference_ms,
            "trackCount": track_count,
            "noteCount": note_count,
            "clipCount": clip_count,
            "usedCheckpoint": used_checkpoint,
            "documentId": document.get("id"),
        }
        json.dump({"ok": True, "document": document, "metrics": metrics}, sys.stdout)
        return 0
    except Exception as exc:  # noqa: BLE001 — sidecar must never crash Electron
        _log(traceback.format_exc())
        json.dump(
            {
                "ok": False,
                "error": str(exc),
                "metrics": {
                    "inferenceMs": int((time.perf_counter() - t0) * 1000),
                    "usedCheckpoint": used_checkpoint,
                },
            },
            sys.stdout,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
