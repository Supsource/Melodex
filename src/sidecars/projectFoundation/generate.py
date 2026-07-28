#!/usr/bin/env python3
"""
Project Foundation Model sidecar for Melodex Electron (Producer Brain).

Reads JSON from stdin:
  { "productionPlan": {...}, "checkpoint"?: str, "vocab_size"?: int }

Writes JSON to stdout:
  { "ok": bool, "document"?: CorpusDocument, "metrics": {...}, "error"?: str, "diagnostics"?: {...} }

Logs Producer Brain progress to stderr.
"""

from __future__ import annotations

import json
import sys
import time
import traceback
from pathlib import Path
from typing import Any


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
    # Prefer repo root relative to source or dist sidecars
    for parents_up in (3, 2, 4):
        try:
            candidate = here.parents[parents_up] / "training"
            if candidate.is_dir() and (candidate / "models").is_dir():
                return candidate
        except IndexError:
            continue
    # cwd fallback (Electron process.cwd = repo)
    cwd_training = Path.cwd() / "training"
    if cwd_training.is_dir():
        return cwd_training
    return here.parents[3] / "training"


def _detect_device(torch_mod: Any) -> str:
    if torch_mod.cuda.is_available():
        return "CUDA"
    if getattr(torch_mod.backends, "mps", None) and torch_mod.backends.mps.is_available():
        return "MPS"
    return "CPU"


def _is_harmony_path(path: str) -> bool:
    lower = path.replace("\\", "/").lower()
    markers = (
        "/harmony/",
        "/harmony_",
        "harmony_smoke",
        "harmony_transformer",
        "harmony-epoch",
        "harmony_v0",
    )
    return any(m in lower for m in markers)


PFM_STATE_MARKERS = (
    "control_proj.weight",
    "token_embed.weight",
    "lm_head.weight",
)


def _assert_pfm_checkpoint(state: dict[str, Any], checkpoint: str) -> None:
    if _is_harmony_path(checkpoint):
        raise RuntimeError(
            f"Checkpoint looks like a Harmony Transformer path and was rejected: {checkpoint}"
        )
    keys = set(state.keys()) if isinstance(state, dict) else set()
    # Harmony models typically lack control_proj
    has_control = any(k.startswith("control_proj") for k in keys)
    has_token = any(k.startswith("token_embed") for k in keys)
    if not has_control or not has_token:
        raise RuntimeError(
            "Checkpoint architecture does not match ProjectFoundationModel "
            f"(missing control_proj / token_embed). Refusing to load: {checkpoint}. "
            f"Keys sample: {sorted(list(keys))[:12]}"
        )
    # Extra: reject obvious harmony-only head shapes without control
    if any(k.startswith("chord") for k in keys) and not has_control:
        raise RuntimeError(
            f"Checkpoint appears to be Harmony Transformer, not ProjectFoundationModel: {checkpoint}"
        )


def _empty_metrics(**extra: Any) -> dict[str, Any]:
    base = {
        "inferenceMs": 0,
        "trackCount": 0,
        "noteCount": 0,
        "clipCount": 0,
        "usedCheckpoint": False,
    }
    base.update(extra)
    return base


def main() -> int:
    raw = sys.stdin.read()
    try:
        payload = json.loads(raw) if raw.strip() else {}
    except json.JSONDecodeError as exc:
        json.dump(
            {"ok": False, "error": f"invalid_json: {exc}", "metrics": _empty_metrics()},
            sys.stdout,
        )
        return 1

    plan = payload.get("productionPlan") or payload.get("production_plan")
    if not isinstance(plan, dict):
        json.dump(
            {
                "ok": False,
                "error": "missing_production_plan",
                "metrics": _empty_metrics(),
            },
            sys.stdout,
        )
        return 1

    checkpoint = payload.get("checkpoint")
    vocab_size = int(payload.get("vocab_size") or payload.get("vocabSize") or 15000)
    device_pref = str(payload.get("device") or "auto")
    temperature = float(payload.get("temperature") if payload.get("temperature") is not None else 1.0)
    seed_raw = payload.get("seed")
    if seed_raw is None:
        # Distinct each Generate: hash prompt + wall time
        prompt = str((plan or {}).get("prompt") or "")
        seed = (hash(f"{prompt}:{time.time_ns()}") & 0x7FFFFFFF) or 1
    else:
        seed = int(seed_raw) & 0x7FFFFFFF

    training_root = _resolve_training_root()
    sys.path.insert(0, str(training_root))

    t0 = time.perf_counter()
    diagnostics: dict[str, Any] = {
        "pythonExecutable": sys.executable,
        "trainingRoot": str(training_root),
    }

    try:
        _log("=== Producer Brain ===")
        _log(f"Python executable: {sys.executable}")

        try:
            import torch
        except ImportError as exc:
            raise RuntimeError(
                "torch is not importable in this Python. "
                "Use training/.venv (pip install -e '.[dev]' in training/). "
                f"executable={sys.executable}"
            ) from exc

        diagnostics["torchVersion"] = torch.__version__
        _log(f"Torch version: {torch.__version__}")

        device_label = _detect_device(torch)
        if device_pref and device_pref not in ("auto", ""):
            device = device_pref
            device_label = device_pref.upper()
        else:
            device = (
                "cuda"
                if device_label == "CUDA"
                else "mps"
                if device_label == "MPS"
                else "cpu"
            )
        diagnostics["device"] = device_label
        _log(f"Device: {device_label}")

        model = None
        used_checkpoint = False

        if not checkpoint:
            raise RuntimeError(
                "No valid Project Foundation Model checkpoint provided. "
                "Train with model=project_foundation or set MELODEX_PFM_CHECKPOINT."
            )

        ckpt_path = Path(str(checkpoint))
        if not ckpt_path.is_file():
            raise RuntimeError(f"Checkpoint file not found: {checkpoint}")

        if _is_harmony_path(str(ckpt_path)):
            raise RuntimeError(
                f"Refusing Harmony checkpoint path: {ckpt_path}. "
                "Only Project Foundation Model checkpoints are allowed."
            )

        _log(f"Checkpoint path: {ckpt_path}")
        _log("Checkpoint type: ProjectFoundationModel (validating...)")

        from omegaconf import OmegaConf
        from models.project_foundation import build_project_foundation_model

        model_cfg: dict[str, Any] = {
            "d_model": 256,
            "n_heads": 8,
            "n_layers": 6,
            "dim_feedforward": 1024,
            "dropout": 0.1,
            "max_seq_len": 512,
            "control_dim": 32,
        }
        # Prefer architecture from companion meta or checkpoint metadata
        meta_path = ckpt_path.parent.parent / "project_foundation_meta.json"
        if meta_path.is_file():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                vocab_size = int(meta.get("vocab_size") or vocab_size)
                if isinstance(meta.get("model"), dict):
                    model_cfg.update(meta["model"])
            except Exception:  # noqa: BLE001
                pass

        payload_ckpt = torch.load(str(ckpt_path), map_location="cpu", weights_only=False)
        state = payload_ckpt.get("model_state", payload_ckpt)
        if isinstance(payload_ckpt, dict) and isinstance(payload_ckpt.get("metadata"), dict):
            md = payload_ckpt["metadata"]
            if isinstance(md.get("model"), dict):
                model_cfg.update(md["model"])
            vocab_size = int(md.get("vocab_size") or vocab_size)

        if not isinstance(state, dict):
            raise RuntimeError(f"Invalid checkpoint payload (no state dict): {ckpt_path}")

        _assert_pfm_checkpoint(state, str(ckpt_path))

        # Infer vocab from embedding rows when present
        emb = state.get("token_embed.weight")
        if emb is not None and hasattr(emb, "shape"):
            vocab_size = int(emb.shape[0])

        cfg = OmegaConf.create({"model": model_cfg})
        model = build_project_foundation_model(cfg, vocab_size=vocab_size, pad_id=0)

        incompatible = model.load_state_dict(state, strict=False)
        missing = list(getattr(incompatible, "missing_keys", []) or [])
        unexpected = list(getattr(incompatible, "unexpected_keys", []) or [])
        critical_missing = [k for k in missing if k.startswith("control_proj")]
        if critical_missing:
            raise RuntimeError(
                "Checkpoint architecture does not match ProjectFoundationModel "
                f"(critical missing keys: {critical_missing}). Aborting."
            )
        if unexpected and any("harmony" in k.lower() for k in unexpected):
            raise RuntimeError(
                f"Checkpoint has Harmony-specific keys; aborting: {unexpected[:8]}"
            )

        model.to(device)
        model.eval()
        used_checkpoint = True
        diagnostics["checkpointType"] = "ProjectFoundationModel"
        diagnostics["checkpointPath"] = str(ckpt_path)
        diagnostics["model"] = model_cfg
        _log("Checkpoint type: ProjectFoundationModel")
        _log(f"Model config: d_model={model_cfg.get('d_model')} n_layers={model_cfg.get('n_layers')}")
        _log("Running Project Foundation Model...")

        from generation import generate_project

        _log("Sampling...")
        _log(f"Generation seed: {seed} temperature: {temperature}")
        document = generate_project(
            plan,
            model=model,
            production_plan=plan,
            device=device,
            temperature=temperature,
            seed=seed,
        )
        inference_ms = int((time.perf_counter() - t0) * 1000)
        track_count = len(document.get("tracks") or [])
        clip_count = len(document.get("clips") or [])
        note_count = _count_notes(document)
        pf = (document.get("extensions") or {}).get("projectFoundation") or {}
        melody_source = pf.get("melodySource") or "absent"
        melody_reason = pf.get("melodyFallbackReason")

        _log(f"Generated tracks: {track_count}")
        _log(f"Generated notes: {note_count}")
        _log(f"Generated clips: {clip_count}")
        _log(f"Inference time: {inference_ms / 1000:.2f} s")
        if melody_source == "model_generated":
            _log("Melody Source: Model Generated")
        elif melody_source == "fallback_template":
            _log(
                f"Melody Source: Fallback Template"
                + (f" ({melody_reason})" if melody_reason else "")
            )
        else:
            _log("Melody Source: Absent")

        phrase_intel = pf.get("phraseIntelligence") or {}
        phrase_metrics = phrase_intel.get("metrics") or {}
        if phrase_metrics:
            _log(f"Phrase count: {phrase_metrics.get('phrase_count', 0)}")
            _log(f"Motif count: {phrase_metrics.get('motif_count', 0)}")
            _log(f"Repeated motifs: {phrase_metrics.get('repeated_motifs', 0)}")
            _log(
                "Phrase lengths (beats): "
                + ",".join(
                    str(x) for x in (phrase_metrics.get("phrase_lengths_beats") or [])
                )
            )
            _log(f"Phrase similarity: {phrase_metrics.get('phrase_similarity', 0)}")
            _log(f"Phrase diversity: {phrase_metrics.get('phrase_diversity', 0)}")
            _log(
                "Cadence locations: "
                + ",".join(
                    str(x) for x in (phrase_metrics.get("cadence_locations") or [])
                )
            )

        metrics = {
            "inferenceMs": inference_ms,
            "trackCount": track_count,
            "noteCount": note_count,
            "clipCount": clip_count,
            "usedCheckpoint": used_checkpoint,
            "documentId": document.get("id"),
            "pythonExecutable": sys.executable,
            "torchVersion": torch.__version__,
            "device": device_label,
            "checkpointType": "ProjectFoundationModel",
            "checkpointPath": str(ckpt_path),
            "melodySource": melody_source,
            "melodyFallbackReason": melody_reason,
            "phraseMetrics": phrase_metrics,
            "ownership": pf.get("ownership"),
            "bassFromModel": pf.get("bassFromModel"),
            "generationSeed": seed,
            "temperature": temperature,
        }
        json.dump(
            {
                "ok": True,
                "document": document,
                "metrics": metrics,
                "diagnostics": diagnostics,
            },
            sys.stdout,
        )
        return 0
    except Exception as exc:  # noqa: BLE001
        _log(traceback.format_exc())
        _log(f"ERROR: {exc}")
        json.dump(
            {
                "ok": False,
                "error": str(exc),
                "metrics": _empty_metrics(
                    inferenceMs=int((time.perf_counter() - t0) * 1000),
                    pythonExecutable=sys.executable,
                ),
                "diagnostics": diagnostics,
            },
            sys.stdout,
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
