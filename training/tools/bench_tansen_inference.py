#!/usr/bin/env python3
"""Small CPU inference bench: load once, warm latency, RSS, sequential + concurrent generates.

Does not train. Uses the frozen Tansen v2 checkpoint when present.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import resource
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

_TRAINING_ROOT = Path(__file__).resolve().parents[1]
if str(_TRAINING_ROOT) not in sys.path:
    sys.path.insert(0, str(_TRAINING_ROOT))

os.environ.setdefault("TANSEN_DEVICE", "cpu")


PLAN = {
    "schemaVersion": "1.0.0",
    "genre": "lofi",
    "mood": "chill",
    "tempoBpm": 85,
    "key": "A minor",
    "bars": 8,
    "structure": [{"section": "verse", "bars": 8}],
    "harmony": {"progression": ["Am7", "Gmaj7"], "rhythmPattern": "pad"},
    "prompt": "bench",
}


def _rss_mb() -> float:
    usage = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if platform.system() == "Darwin":
        return usage / (1024.0 * 1024.0)
    return usage / 1024.0


def main() -> int:
    parser = argparse.ArgumentParser(description="Bench Tansen v2 CPU inference.")
    parser.add_argument("--ckpt", default=os.environ.get("TANSEN_CKPT", ""))
    parser.add_argument("--out", default="")
    args = parser.parse_args()
    if args.ckpt:
        os.environ["TANSEN_CKPT"] = args.ckpt

    from inference.runtime import load_runtime, resolve_checkpoint_path
    from inference.serve_generate import run_loaded_generate

    t0 = time.perf_counter()
    runtime = load_runtime()
    load_ms = (time.perf_counter() - t0) * 1000.0
    rss_after_load = _rss_mb()

    def once(seed: int) -> float:
        t = time.perf_counter()
        out = run_loaded_generate(runtime, production_plan=PLAN, seed=seed, temperature=1.0)
        elapsed = (time.perf_counter() - t) * 1000.0
        doc = out.get("document") or {}
        if "tracks" not in doc:
            raise RuntimeError("bench generate returned no document")
        return elapsed

    warmup_ms = once(1)
    sequential = [once(2), once(3)]
    with ThreadPoolExecutor(max_workers=2) as pool:
        t_conc = time.perf_counter()
        futs = [pool.submit(once, 10), pool.submit(once, 11)]
        concurrent = [f.result() for f in futs]
        concurrent_wall_ms = (time.perf_counter() - t_conc) * 1000.0

    report = {
        "checkpoint": str(resolve_checkpoint_path()),
        "modelVersion": runtime.model_version,
        "tesVersion": runtime.tes_version,
        "device": runtime.device,
        "loadMs": round(load_ms, 2),
        "warmupGenerateMs": round(warmup_ms, 2),
        "sequentialGenerateMs": [round(x, 2) for x in sequential],
        "concurrentGenerateMs": [round(x, 2) for x in concurrent],
        "concurrentWallMs": round(concurrent_wall_ms, 2),
        "rssMbAfterLoad": round(rss_after_load, 2),
        "rssMbPeak": round(_rss_mb(), 2),
        "workersRecommendation": 1,
        "notes": "One in-flight generate per process (TANSEN_MAX_INFLIGHT=1) unless this bench shows headroom.",
    }
    text = json.dumps(report, indent=2)
    print(text)
    if args.out:
        Path(args.out).write_text(text + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
