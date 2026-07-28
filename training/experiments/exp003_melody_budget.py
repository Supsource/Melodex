#!/usr/bin/env python3
"""
Experiment 003 — Melody Generation Budget

Hypothesis: Producer Brain is inference-starved. Training gains cannot appear
because inference requests too few densified melody notes.

Change ONLY the melody note budget at inference. Same checkpoint / model /
dataset / tokenizer / optimizer / architecture.

Budgets evaluated (for bars=8 unless noted):
  - baseline:  max(8, min(32, bars*3))  → 24
  - bars_x3:   bars*3                   → 24 (uncapped formula)
  - bars_x5:   bars*5                   → 40
  - bars_x7:   bars*7                   → 56
  - adaptive:  min(64, max(bars*3, bars*8)) → 64

Usage:
  cd training && . .venv/bin/activate
  python -m experiments.exp003_melody_budget
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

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
from experiments import exp001_pop909_baseline as exp001
from generation import generate_project
from generation.corpus_to_midi import write_corpus_midi
from generation.production_plan import production_plan_to_request
from evaluation.arrangement_metrics import score_arrangement
from collections import Counter

EXPERIMENT_ID = "exp003_melody_budget"
SEED = 42

BudgetFn = Callable[[int], int]


def budget_baseline(bars: int) -> int:
    return max(8, min(32, bars * 3))


def budget_bars_x3(bars: int) -> int:
    return max(8, bars * 3)


def budget_bars_x5(bars: int) -> int:
    return max(8, bars * 5)


def budget_bars_x7(bars: int) -> int:
    return max(8, bars * 7)


def budget_adaptive(bars: int) -> int:
    """Target denser timeline coverage without exploding past densified onset span."""
    return min(64, max(bars * 3, bars * 8))


BUDGETS: list[tuple[str, BudgetFn, str]] = [
    ("baseline", budget_baseline, "max(8, min(32, bars*3)) — current production"),
    ("bars_x3", budget_bars_x3, "bars*3 (no 32 ceiling)"),
    ("bars_x5", budget_bars_x5, "bars*5"),
    ("bars_x7", budget_bars_x7, "bars*7"),
    ("adaptive", budget_adaptive, "min(64, max(bars*3, bars*8))"),
]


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
    hard = {"wall_of_sound", "static_harmony", "no_notes", "empty_lead", "corrupt"}
    return not any(f in hard for f in flags)


def _lead_note_count(doc: dict[str, Any]) -> int:
    return len(lead_melody_notes(doc))


def _eval_budget(
    *,
    label: str,
    budget_fn: BudgetFn,
    model: Any,
    device: str,
    out_dir: Path,
) -> dict[str, Any]:
    projects_dir = out_dir / "projects"
    midi_dir = out_dir / "midi"
    projects_dir.mkdir(parents=True, exist_ok=True)
    midi_dir.mkdir(parents=True, exist_ok=True)

    rows: list[dict[str, Any]] = []
    ownership_vals: list[float] = []
    infer_ms: list[float] = []

    for case in BENCHMARK_PROMPTS:
        plan = case["plan"]
        bars = int(plan.get("bars") or 8)
        n_budget = budget_fn(bars)
        t0 = time.perf_counter()
        doc = generate_project(
            production_plan_to_request(plan),
            model=model,
            production_plan=plan,
            device=device,
            melody_note_budget=n_budget,
        )
        infer_ms.append((time.perf_counter() - t0) * 1000.0)

        metrics = score_arrangement(doc)
        mfa_a = analyze_document(
            doc, project_id=str(case["id"]), meta={"prompt": case["prompt"]}
        )
        mfa = mfa_a.metrics
        flags = [f for f in str(mfa.get("failureFlags") or "").split("|") if f]
        pf = (doc.get("extensions") or {}).get("projectFoundation") or {}
        ownership = pf.get("ownership") or {}
        overall = ownership.get("overallPct")
        if isinstance(overall, (int, float)):
            ownership_vals.append(float(overall))

        entry = {
            "id": case["id"],
            "prompt": case["prompt"],
            "bars": bars,
            "melodyNoteBudget": n_budget,
            "leadNoteCount": _lead_note_count(doc),
            "wall_of_sound": int(
                "wall_of_sound" in flags or int(mfa.get("wallOfSound") or 0) == 1
            ),
            "static_harmony": int("static_harmony" in flags),
            "no_motif_repeat": int("no_motif_repeat" in flags),
            "meanPhraseLengthBeats": mfa.get("meanPhraseLengthBeats"),
            "melodyEntropy": _pitch_entropy(doc),
            "keepable": _keepable(flags),
            "ownershipOverallPct": overall,
            "arrangementScore": metrics.get("arrangementScore"),
            "failureFlags": flags,
            "inferenceMs": round(infer_ms[-1], 1),
        }
        rows.append(entry)
        (projects_dir / f"{case['id']}.json").write_text(
            json.dumps(
                {"label": label, "prompt": case["prompt"], "metrics": entry, "document": doc},
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        write_corpus_midi(doc, midi_dir / f"{case['id']}.mid")

    n = max(1, len(rows))
    averages = {
        "melody_note_budget": rows[0]["melodyNoteBudget"] if rows else None,
        "lead_note_count": round(sum(r["leadNoteCount"] for r in rows) / n, 2),
        "wall_of_sound": round(sum(r["wall_of_sound"] for r in rows) / n, 4),
        "static_harmony": round(sum(r["static_harmony"] for r in rows) / n, 4),
        "no_motif_repeat": round(sum(r["no_motif_repeat"] for r in rows) / n, 4),
        "keep_rate": round(sum(1 for r in rows if r["keepable"]) / n, 4),
        "average_phrase_length": round(
            sum(float(r["meanPhraseLengthBeats"] or 0) for r in rows) / n, 4
        ),
        "melody_entropy": round(sum(float(r["melodyEntropy"] or 0) for r in rows) / n, 4),
        "ownership_overall_pct": round(
            sum(ownership_vals) / max(1, len(ownership_vals)), 2
        )
        if ownership_vals
        else None,
        "inference_ms_mean": round(sum(infer_ms) / n, 1),
    }

    loaded = load_documents(list(iter_project_files(projects_dir)))
    write_analyses_csv(
        [
            analysis_to_flat_row(analyze_document(doc, project_id=pid, meta=meta))
            for pid, doc, meta in loaded
        ],
        out_dir / "failure_metrics.csv",
    )

    summary = {
        "label": label,
        "averages": averages,
        "prompts": rows,
    }
    (out_dir / "eval_summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    return summary


def _score_idea_quality(avg: dict[str, Any]) -> float:
    """
    Composite for 'better musical ideas' (higher is better).
    Primary: phrase length, motif (1 - no_motif), entropy, keep_rate.
    Soft penalty: wall_of_sound.
    """
    phrase = float(avg.get("average_phrase_length") or 0)
    motif = 1.0 - float(avg.get("no_motif_repeat") or 0)
    entropy = float(avg.get("melody_entropy") or 0)
    keep = float(avg.get("keep_rate") or 0)
    wall = float(avg.get("wall_of_sound") or 0)
    # Normalize phrase roughly into [0,1] with soft cap ~16 beats
    phrase_n = min(1.0, phrase / 16.0)
    entropy_n = min(1.0, entropy / 4.0)
    return round(
        0.35 * phrase_n
        + 0.30 * motif
        + 0.20 * entropy_n
        + 0.15 * keep
        - 0.25 * wall,
        4,
    )


def _significant_vs_baseline(
    candidate: dict[str, Any], baseline: dict[str, Any]
) -> dict[str, Any]:
    """Heuristic significance: clear move on ≥2 primary metrics, keep not worse."""
    keys_higher = ("average_phrase_length", "melody_entropy", "keep_rate")
    keys_lower = ("no_motif_repeat",)
    improvements = 0
    details: list[str] = []
    for k in keys_higher:
        d = float(candidate[k] or 0) - float(baseline[k] or 0)
        # Relative thresholds
        if k == "average_phrase_length" and d >= 1.0:
            improvements += 1
            details.append(f"{k}+{d:.2f}")
        elif k == "melody_entropy" and d >= 0.15:
            improvements += 1
            details.append(f"{k}+{d:.2f}")
        elif k == "keep_rate" and d >= 0.0:
            # not a counted improvement unless rising
            if d > 0:
                improvements += 1
                details.append(f"{k}+{d:.2f}")
        elif k == "keep_rate" and d < -0.05:
            details.append(f"{k} regress {d:.2f}")
    for k in keys_lower:
        d = float(candidate[k] or 0) - float(baseline[k] or 0)
        if d <= -0.2:
            improvements += 1
            details.append(f"{k}{d:.2f}")
    keep_ok = float(candidate.get("keep_rate") or 0) + 1e-9 >= float(
        baseline.get("keep_rate") or 0
    ) - 0.05
    return {
        "significant": improvements >= 2 and keep_ok,
        "improvements": improvements,
        "details": details,
        "keep_ok": keep_ok,
    }


def _write_report(
    run_dir: Path,
    *,
    checkpoint: Path,
    results: list[dict[str, Any]],
) -> Path:
    by_label = {r["label"]: r for r in results}
    baseline_avg = by_label["baseline"]["averages"]

    ranked = sorted(
        results,
        key=lambda r: (
            _score_idea_quality(r["averages"]),
            -int(r["averages"].get("melody_note_budget") or 0),
        ),
        reverse=True,
    )

    recommendation = None
    # Prefer smallest budget among those significantly better than baseline
    ordered_by_budget = sorted(
        results, key=lambda r: int(r["averages"].get("melody_note_budget") or 0)
    )
    for r in ordered_by_budget:
        if r["label"] == "baseline":
            continue
        sig = _significant_vs_baseline(r["averages"], baseline_avg)
        if sig["significant"]:
            recommendation = {
                "label": r["label"],
                "budget": r["averages"]["melody_note_budget"],
                "reason": (
                    f"Smallest budget with ≥2 primary metric gains vs baseline "
                    f"({', '.join(sig['details']) or 'composite'})."
                ),
                "significance": sig,
                "idea_score": _score_idea_quality(r["averages"]),
            }
            break

    if recommendation is None:
        # Fall back to best composite that beats baseline score
        base_score = _score_idea_quality(baseline_avg)
        for r in ordered_by_budget:
            if r["label"] == "baseline":
                continue
            sc = _score_idea_quality(r["averages"])
            if sc > base_score + 0.03:
                recommendation = {
                    "label": r["label"],
                    "budget": r["averages"]["melody_note_budget"],
                    "reason": (
                        "No budget met the strict ≥2-metric significance bar; "
                        f"recommending smallest budget with composite idea score "
                        f"{sc} > baseline {base_score}."
                    ),
                    "significance": _significant_vs_baseline(
                        r["averages"], baseline_avg
                    ),
                    "idea_score": sc,
                }
                break

    if recommendation is None:
        recommendation = {
            "label": "baseline",
            "budget": baseline_avg["melody_note_budget"],
            "reason": (
                "No larger budget produced significantly better musical ideas on "
                "this checkpoint/prompt set — keep current budget."
            ),
            "significance": {"significant": False},
            "idea_score": _score_idea_quality(baseline_avg),
        }

    lines = [
        "# Experiment 003 — Melody Generation Budget",
        "",
        f"- runDir: `{run_dir}`",
        f"- generatedAt: {datetime.now(timezone.utc).isoformat()}",
        f"- checkpoint: `{checkpoint}`",
        f"- seed: `{SEED}`",
        "- unchanged: model, dataset, tokenizer, optimizer, architecture",
        "- changed: densified melody note budget at inference only",
        "",
        "## Hypothesis",
        "",
        "Producer Brain is inference-starved; larger note budgets should surface "
        "training quality that Exp002 could not.",
        "",
        "## Recommendation",
        "",
        f"**Use budget `{recommendation['label']}` "
        f"(n={recommendation['budget']})**.",
        "",
        recommendation["reason"],
        "",
        f"- idea_score: `{recommendation['idea_score']}`",
        "",
        "## Results (8-bar prompts)",
        "",
        "| Budget | n | lead notes | phrase len | no_motif | entropy | keep | wall | infer ms | idea score |",
        "|--------|---|------------|------------|----------|---------|------|------|----------|------------|",
    ]
    for r in ordered_by_budget:
        a = r["averages"]
        mark = " ← recommend" if r["label"] == recommendation["label"] else ""
        lines.append(
            f"| {r['label']} | {a['melody_note_budget']} | {a['lead_note_count']} | "
            f"{a['average_phrase_length']} | {a['no_motif_repeat']} | {a['melody_entropy']} | "
            f"{a['keep_rate']} | {a['wall_of_sound']} | {a['inference_ms_mean']} | "
            f"{_score_idea_quality(a)}{mark} |"
        )

    lines += [
        "",
        "## Ranking by idea score",
        "",
    ]
    for i, r in enumerate(ranked, 1):
        lines.append(
            f"{i}. `{r['label']}` n={r['averages']['melody_note_budget']} "
            f"score={_score_idea_quality(r['averages'])}"
        )

    lines += [
        "",
        "## Artifacts",
        "",
        "- Per budget: `<budget>/midi/*.mid`, `<budget>/projects/`, "
        "`<budget>/failure_metrics.csv`, `<budget>/eval_summary.json`",
        "- `comparison.json`",
        "",
        "## Listener notes",
        "",
        "- A/B `baseline/midi` vs recommended budget folder on the same prompt ids.",
        "- Watch whether higher budgets fill later bars or just densify the start "
        "(onset clustering).",
        "",
    ]

    path = run_dir / "TRAINING_REPORT.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    (run_dir / "recommendation.json").write_text(
        json.dumps(recommendation, indent=2) + "\n", encoding="utf-8"
    )
    return path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Experiment 003 — Melody Generation Budget")
    parser.add_argument("--device", default=None)
    parser.add_argument(
        "--checkpoint",
        type=Path,
        default=None,
        help="PFM checkpoint (default: latest Exp001 best_validation_loss)",
    )
    parser.add_argument("--run-dir", type=Path, default=None)
    args = parser.parse_args(argv)

    device = exp001._pick_device(args.device)
    if args.checkpoint:
        ckpt = args.checkpoint
        meta_fb = ckpt.parent.parent / "project_foundation_meta.json"
    else:
        exp001_run = exp001.ROOT / "outputs" / "experiments" / "exp001_pop909_baseline"
        # reuse helper from exp002 pattern
        runs = sorted(
            [p for p in exp001_run.iterdir() if p.is_dir()],
            key=lambda p: p.name,
        )
        if not runs:
            raise SystemExit("No Exp001 run found — train Exp001 first")
        run = runs[-1]
        ckpt = run / "checkpoints" / "best_validation_loss.pt"
        if not ckpt.is_file():
            ckpt = run / "checkpoints" / "last.pt"
        meta_fb = run / "project_foundation_meta.json"

    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    run_dir = args.run_dir or (
        ROOT / "outputs" / "experiments" / EXPERIMENT_ID / ts
    )
    run_dir.mkdir(parents=True, exist_ok=True)

    print(f"[exp003] run_dir={run_dir}")
    print(f"[exp003] checkpoint={ckpt}")
    print(f"[exp003] device={device}")

    model, model_cfg, vocab_size = exp001._load_model(ckpt, meta_fb, device)

    (run_dir / "experiment_meta.json").write_text(
        json.dumps(
            {
                "experimentId": EXPERIMENT_ID,
                "seed": SEED,
                "checkpoint": str(ckpt),
                "device": device,
                "model": model_cfg,
                "vocab_size": vocab_size,
                "budgets": [
                    {"id": i, "formula": f, "n_for_8_bars": fn(8)}
                    for i, fn, f in BUDGETS
                ],
                "unchanged": [
                    "model weights",
                    "dataset",
                    "tokenizer",
                    "optimizer",
                    "architecture",
                ],
                "changed": ["melody_note_budget at generate_project inference"],
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    results: list[dict[str, Any]] = []
    for label, fn, formula in BUDGETS:
        print(f"[exp003] budget={label} n(8bars)={fn(8)} ({formula})")
        summary = _eval_budget(
            label=label,
            budget_fn=fn,
            model=model,
            device=device,
            out_dir=run_dir / label,
        )
        summary["formula"] = formula
        results.append(summary)
        print(f"  averages={json.dumps(summary['averages'])}")

    comparison = {
        "budgets": {
            r["label"]: {
                **r["averages"],
                "idea_score": _score_idea_quality(r["averages"]),
                "formula": r.get("formula"),
            }
            for r in results
        }
    }
    (run_dir / "comparison.json").write_text(
        json.dumps(comparison, indent=2) + "\n", encoding="utf-8"
    )

    report = _write_report(run_dir, checkpoint=ckpt, results=results)
    rec = json.loads((run_dir / "recommendation.json").read_text(encoding="utf-8"))
    print(f"[exp003] TRAINING_REPORT → {report}")
    print(f"[exp003] recommend={rec['label']} n={rec['budget']}")
    print(json.dumps(comparison, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
