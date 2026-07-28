#!/usr/bin/env python3
"""Install a PFM checkpoint into training/outputs/project_foundation/released/.

Inference does NOT need the POP909 MIDI corpus — only this released .pt
(and training/.venv). Other machines: copy the released/ folder or set
MELODEX_PFM_CHECKPOINT.

Usage:
  python training/tools/install_pfm_checkpoint.py
  python training/tools/install_pfm_checkpoint.py --src path/to/best_validation_loss.pt
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TRAINING = ROOT / "training"
RELEASED_DIR = TRAINING / "outputs" / "project_foundation" / "released" / "checkpoints"
RELEASED_META = TRAINING / "outputs" / "project_foundation" / "released" / "install_meta.json"


def _find_default_source() -> Path | None:
    """Prefer newest Exp004, then Exp001/002/003 best_validation_loss.pt."""
    experiments = TRAINING / "outputs" / "experiments"
    if not experiments.is_dir():
        return None

    preferred_prefixes = (
        "exp004_",
        "exp001_pop909_baseline",
        "exp002_",
        "exp003_",
    )
    candidates: list[tuple[int, float, Path]] = []
    for exp_dir in experiments.iterdir():
        if not exp_dir.is_dir():
            continue
        name = exp_dir.name
        tier = 0
        for i, prefix in enumerate(preferred_prefixes):
            if name.startswith(prefix) or prefix.rstrip("_") in name:
                tier = 100 - i * 10
                break
        if tier == 0 and name.startswith("exp"):
            tier = 20
        if tier == 0:
            continue
        for ckpt in exp_dir.rglob("best_validation_loss.pt"):
            if "harmony" in str(ckpt).lower():
                continue
            mtime = ckpt.stat().st_mtime
            candidates.append((tier, mtime, ckpt))

    if not candidates:
        return None
    candidates.sort(key=lambda t: (t[0], t[1]), reverse=True)
    return candidates[0][2]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--src",
        type=Path,
        default=None,
        help="Source .pt file (default: newest Exp004/Exp001 best_validation_loss.pt)",
    )
    parser.add_argument(
        "--name",
        default="best_validation_loss.pt",
        help="Destination filename under released/checkpoints/",
    )
    args = parser.parse_args()

    src: Path | None = args.src
    if src is None:
        src = _find_default_source()
    if src is None or not src.is_file():
        print(
            "No source checkpoint found. Pass --src path/to/best_validation_loss.pt",
            file=sys.stderr,
        )
        return 1

    src = src.resolve()
    RELEASED_DIR.mkdir(parents=True, exist_ok=True)
    dest = RELEASED_DIR / args.name
    shutil.copy2(src, dest)

    # Copy sibling meta if present
    for sibling in ("project_foundation_meta.json", "config.yaml", "TRAINING_REPORT.md"):
        sibling_src = src.parent.parent / sibling
        if not sibling_src.is_file():
            sibling_src = src.parent / sibling
        if sibling_src.is_file():
            shutil.copy2(sibling_src, RELEASED_DIR.parent / sibling_src.name)

    meta = {
        "installed_at": datetime.now(timezone.utc).isoformat(),
        "source": str(src),
        "dest": str(dest),
        "size_bytes": dest.stat().st_size,
        "note": (
            "Inference uses this released checkpoint. "
            "POP909 MIDI is not required on other machines — copy released/ + training/.venv."
        ),
    }
    RELEASED_META.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    print(f"Installed PFM checkpoint:\n  {src}\n→ {dest}")
    print(f"Meta: {RELEASED_META}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
