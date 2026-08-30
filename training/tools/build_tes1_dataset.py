#!/usr/bin/env python3
"""Build TES-1 shards from first-party synthetic data (legal default)."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from datasets.tes1_dataset import build_tes1_shards


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--out", default=str(ROOT / "outputs" / "datasets" / "tansen_tes1"))
    p.add_argument("--n-synthetic", type=int, default=64)
    p.add_argument("--max-length", type=int, default=512)
    args = p.parse_args()
    manifest = build_tes1_shards(
        out_dir=args.out,
        n_synthetic=args.n_synthetic,
        max_length=args.max_length,
    )
    print(manifest)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
