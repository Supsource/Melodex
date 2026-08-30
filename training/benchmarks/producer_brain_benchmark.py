#!/usr/bin/env python3
"""
Producer Brain offline arrangement benchmark.

Fixed prompt set → Project Foundation Model (or assemble-only) → metrics JSON.

Reports are written under training/outputs/benchmarks/<run_id>/ so training
runs can be compared over time.

Usage:
  cd training && . .venv/bin/activate
  python -m benchmarks.producer_brain_benchmark
  python -m benchmarks.producer_brain_benchmark --checkpoint path/to/last.pt
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from evaluation.arrangement_metrics import score_arrangement
from generation import generate_project
from generation.production_plan import production_plan_to_request

BENCHMARK_PROMPTS: list[dict[str, Any]] = [
    {
        "id": "chill_lofi",
        "prompt": "chill lofi beat",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "chill lofi beat",
            "genre": "lofi",
            "mood": "chill",
            "tempoBpm": 85,
            "key": "A minor",
            "bars": 8,
            "energy": 0.35,
            "structure": [
                {"section": "intro", "bars": 2},
                {"section": "verse", "bars": 4},
                {"section": "outro", "bars": 2},
            ],
            "harmony": {
                "progression": ["Am7", "Dm7", "G7", "Cmaj7"],
                "rhythmPattern": "laid-back",
            },
            "tracks": [
                {"type": "drums", "density": 0.5},
                {"type": "bass", "style": "warm"},
                {"type": "chords", "instrumentHint": "rhodes"},
                {"type": "pads"},
            ],
        },
    },
    {
        "id": "piano_ballad",
        "prompt": "piano ballad",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "piano ballad",
            "genre": "ballad",
            "mood": "emotional",
            "tempoBpm": 72,
            "key": "C major",
            "bars": 8,
            "energy": 0.4,
            "structure": [
                {"section": "verse", "bars": 4},
                {"section": "chorus", "bars": 4},
            ],
            "harmony": {
                "progression": ["C", "G", "Am", "F"],
                "rhythmPattern": "sustained",
            },
            "tracks": [
                {"type": "drums", "density": 0.3},
                {"type": "bass"},
                {"type": "chords", "instrumentHint": "piano"},
                {"type": "pads"},
            ],
        },
    },
    {
        "id": "synthwave",
        "prompt": "synthwave",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "synthwave",
            "genre": "synthwave",
            "mood": "energetic",
            "tempoBpm": 110,
            "key": "F minor",
            "bars": 8,
            "energy": 0.75,
            "structure": [
                {"section": "intro", "bars": 2},
                {"section": "verse", "bars": 3},
                {"section": "chorus", "bars": 3},
            ],
            "harmony": {
                "progression": ["Fm", "Db", "Eb", "Cm"],
                "rhythmPattern": "driving",
            },
            "tracks": [
                {"type": "drums"},
                {"type": "bass"},
                {"type": "chords"},
                {"type": "melody"},
                {"type": "pads"},
            ],
        },
    },
    {
        "id": "ambient_soundtrack",
        "prompt": "ambient soundtrack",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "ambient soundtrack",
            "genre": "ambient",
            "mood": "chill",
            "tempoBpm": 70,
            "key": "D minor",
            "bars": 8,
            "energy": 0.25,
            "structure": [
                {"section": "intro", "bars": 4},
                {"section": "verse", "bars": 4},
            ],
            "harmony": {
                "progression": ["Dm", "Bb", "F", "C"],
                "rhythmPattern": "pad",
            },
            "tracks": [
                {"type": "pads"},
                {"type": "chords", "instrumentHint": "electric piano"},
                {"type": "bass", "density": 0.2},
            ],
        },
    },
    {
        "id": "trap_beat",
        "prompt": "trap beat",
        "plan": {
            "schemaVersion": "1.0.0",
            "prompt": "trap beat",
            "genre": "trap",
            "mood": "energetic",
            "tempoBpm": 140,
            "key": "G minor",
            "bars": 8,
            "energy": 0.85,
            "structure": [
                {"section": "intro", "bars": 2},
                {"section": "verse", "bars": 4},
                {"section": "chorus", "bars": 2},
            ],
            "harmony": {
                "progression": ["Gm", "Eb", "F", "Dm"],
                "rhythmPattern": "trap hats",
            },
            "tracks": [
                {"type": "drums", "density": 0.9},
                {"type": "bass"},
                {"type": "chords"},
                {"type": "melody"},
            ],
        },
    },
]


def _try_load_model(checkpoint: Path | None, device: str):
    if checkpoint is None or not checkpoint.is_file():
        return None
    try:
        import torch
        from omegaconf import OmegaConf
        from models.project_foundation import build_project_foundation_model

        payload = torch.load(str(checkpoint), map_location="cpu", weights_only=False)
        state = payload.get("model_state", payload)
        meta = payload.get("metadata") if isinstance(payload, dict) else {}
        model_cfg = {
            "d_model": 256,
            "n_heads": 8,
            "n_layers": 6,
            "dim_feedforward": 1024,
            "dropout": 0.1,
            "max_seq_len": 512,
            "control_dim": 32,
        }
        if isinstance(meta, dict) and isinstance(meta.get("model"), dict):
            model_cfg.update(meta["model"])
        vocab_size = 512
        emb = state.get("token_embed.weight") if isinstance(state, dict) else None
        if emb is not None and hasattr(emb, "shape"):
            vocab_size = int(emb.shape[0])
        cfg = OmegaConf.create({"model": model_cfg})
        model = build_project_foundation_model(cfg, vocab_size=vocab_size, pad_id=0)
        model.load_state_dict(state, strict=False)
        model.to(device)
        model.eval()
        return model
    except Exception as exc:  # noqa: BLE001
        print(f"[benchmark] Could not load checkpoint ({exc}); assemble-only mode", file=sys.stderr)
        return None


def run_benchmark(
    *,
    checkpoint: Path | None = None,
    out_dir: Path | None = None,
    device: str = "cpu",
    run_id: str | None = None,
) -> dict[str, Any]:
    run_id = run_id or datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = out_dir or (ROOT / "outputs" / "benchmarks" / run_id)
    out.mkdir(parents=True, exist_ok=True)

    model = _try_load_model(checkpoint, device)
    results: list[dict[str, Any]] = []
    t0 = time.perf_counter()

    for case in BENCHMARK_PROMPTS:
        plan = case["plan"]
        started = time.perf_counter()
        document = generate_project(
            production_plan_to_request(plan),
            model=model,
            production_plan=plan,
            device=device if model is not None else None,
        )
        inference_ms = (time.perf_counter() - started) * 1000
        metrics = score_arrangement(document)
        # Simple validation stand-in (track/note presence)
        validation_score = 100
        if metrics["trackCount"] < 3:
            validation_score -= 30
        if metrics["noteCount"] < 8:
            validation_score -= 40
        if "flattened_clips" in metrics["warnings"]:
            validation_score -= 15
        validation_score = max(0, validation_score)

        from evaluation.metrics.decoded import document_music_metrics

        entry = {
            "id": case["id"],
            "prompt": case["prompt"],
            "inferenceMs": round(inference_ms, 1),
            "validationScore": validation_score,
            **metrics,
            "decodedMusic": document_music_metrics(document),
            "documentId": document.get("id"),
        }
        results.append(entry)
        (out / f"{case['id']}.json").write_text(
            json.dumps({"document": document, "metrics": entry}, indent=2) + "\n",
            encoding="utf-8",
        )

    summary = {
        "runId": run_id,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "checkpoint": str(checkpoint) if checkpoint else None,
        "device": device,
        "modelLoaded": model is not None,
        "totalMs": round((time.perf_counter() - t0) * 1000, 1),
        "prompts": results,
        "averages": {
            "arrangementScore": round(
                sum(r["arrangementScore"] for r in results) / len(results), 1
            ),
            "transitionScore": round(
                sum(r["transitionScore"] for r in results) / len(results), 1
            ),
            "harmonyConsistency": round(
                sum(r["harmonyConsistency"] for r in results) / len(results), 1
            ),
            "validationScore": round(
                sum(r["validationScore"] for r in results) / len(results), 1
            ),
            "motifReuse": round(sum(r["motifReuse"] for r in results) / len(results), 1),
        },
    }
    (out / "report.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary["averages"], indent=2))
    print(f"[benchmark] wrote {out / 'report.json'}")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Producer Brain arrangement benchmark")
    parser.add_argument("--checkpoint", type=Path, default=None)
    parser.add_argument("--out-dir", type=Path, default=None)
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--run-id", default=None)
    args = parser.parse_args()
    run_benchmark(
        checkpoint=args.checkpoint,
        out_dir=args.out_dir,
        device=args.device,
        run_id=args.run_id,
    )


if __name__ == "__main__":
    main()
