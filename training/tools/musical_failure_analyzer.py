#!/usr/bin/env python3
"""
Musical Failure Analyzer CLI — batch metrics over generated projects.

Does NOT change generation. Reads CorpusDocument JSON (or experiment wrappers)
and exports CSV for comparing hundreds of runs.

Usage:
  cd training && . .venv/bin/activate
  python -m tools.musical_failure_analyzer \\
    --input outputs/experiments/melody_ownership/20260725T134634Z \\
    --out outputs/analysis/failure_metrics.csv

  # Also writes failure_patterns.csv next to --out
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from analysis.musical_failure_analyzer import (
    analysis_to_flat_row,
    analyze_document,
    iter_project_files,
    load_documents,
    summarize_failure_patterns,
    write_analyses_csv,
    write_pattern_summary_csv,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Analyze generated Melodex projects → CSV (no generation)."
    )
    parser.add_argument(
        "--input",
        "-i",
        type=Path,
        nargs="+",
        required=True,
        help="JSON file(s) or directories of generated projects",
    )
    parser.add_argument(
        "--out",
        "-o",
        type=Path,
        default=None,
        help="Output CSV path (default: outputs/analysis/musical_failure_<ts>.csv)",
    )
    parser.add_argument(
        "--summary-json",
        type=Path,
        default=None,
        help="Optional JSON dump of per-project metrics",
    )
    args = parser.parse_args(argv)

    files: list[Path] = []
    for p in args.input:
        p = p.resolve()
        if not p.exists():
            print(f"[warn] missing input: {p}", file=sys.stderr)
            continue
        files.extend(iter_project_files(p))

    docs = load_documents(files)
    if not docs:
        print("[error] no CorpusDocuments found", file=sys.stderr)
        return 1

    rows: list[dict] = []
    for project_id, document, meta in docs:
        analysis = analyze_document(document, project_id=project_id, meta=meta)
        rows.append(analysis_to_flat_row(analysis))

    out = args.out
    if out is None:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        out = ROOT / "outputs" / "analysis" / f"musical_failure_{stamp}.csv"
    out = out.resolve()
    write_analyses_csv(rows, out)

    patterns = summarize_failure_patterns(rows)
    pattern_path = out.with_name(out.stem + "_patterns.csv")
    write_pattern_summary_csv(patterns, pattern_path)

    if args.summary_json:
        args.summary_json.parent.mkdir(parents=True, exist_ok=True)
        args.summary_json.write_text(
            json.dumps({"projects": rows, "patterns": patterns}, indent=2) + "\n",
            encoding="utf-8",
        )

    print(f"[mfa] projects={len(rows)}")
    print(f"[mfa] wrote {out}")
    print(f"[mfa] wrote {pattern_path}")
    if patterns:
        top = ", ".join(f"{p['flag']}={p['count']}" for p in patterns[:5])
        print(f"[mfa] top flags: {top}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
