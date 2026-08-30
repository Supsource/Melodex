#!/usr/bin/env python3
"""Pitch-temperature sweep on a frozen Tansen checkpoint. No retraining."""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import torch

from generation.sidecar_load import load_sidecar_model

sys.path.insert(0, str(ROOT / "tools"))
from eval_tansen_exp import tes1_generate, tv

D3_HOLDOUT_BASELINE = {
    "source": "outputs/eval/tansen_exp_real_v1_d3_best/holdout.json",
    "meanMelodyLeapRate": 0.5455328576266648,
    "meanRestEvents": 13.5,
    "melodyModelGenerated": "20/20",
    "fallbackPct": 0.0,
    "meanMelodyNotesTes1": 18.15,
    "meanChordNotesTes1": 22.6,
    "diversityMeanTv": 0.6095804988662132,
}

D3_DATASET_AUDIT = {
    "meanRestEvents": 16.0988,
    "largeIntervalRate": 0.04368652642914168,
    "meanMelodyNotes": 33.3166,
    "meanChordNotes": 30.808,
}


def pc_entropy(pcs: list[int]) -> float:
    if not pcs:
        return 0.0
    n = len(pcs)
    counts: dict[int, int] = {}
    for p in pcs:
        counts[p] = counts.get(p, 0) + 1
    ent = 0.0
    for c in counts.values():
        q = c / n
        ent -= q * math.log2(q)
    return ent


def summarize_protocol(rows: list[dict], div_rows: list[dict], *, pitch_temperature: float) -> dict:
    n = len(rows)
    mel_m = sum(1 for r in rows if r.get("melodySource") == "model_generated")
    bass_m = sum(1 for r in rows if r.get("bassFromModel"))
    chord_m = sum(1 for r in rows if r.get("chordsFromModel"))
    fallback = sum(1 for r in rows if r.get("melodySource") != "model_generated")
    tes_ok = sum(1 for r in rows if r.get("tesOk"))
    leap_n = sum(int(r.get("melodyLeapCount") or 0) for r in rows)
    int_n = sum(int(r.get("melodyIntervalCount") or 0) for r in rows)
    sparse = sum(1 for r in rows if int(r.get("melodyNotesTes1") or 0) < 4)
    pcs = [d["pc"] for d in div_rows]
    tvs = []
    for i in range(len(pcs)):
        for j in range(i + 1, len(pcs)):
            tvs.append(tv(pcs[i], pcs[j]))
    mean_tv = sum(tvs) / max(1, len(tvs))
    mean_ent = sum(pc_entropy(r.get("pc") or []) for r in rows) / max(1, n)
    mean_leap = sum(float(r.get("melodyLeapRate") or 0) for r in rows) / max(1, n)
    mean_rest = sum(int(r.get("restEvents") or 0) for r in rows) / max(1, n)
    mean_mel = sum(int(r.get("melodyNotesTes1") or 0) for r in rows) / max(1, n)
    mean_ms = sum(float(r.get("ms") or 0) for r in rows) / max(1, n)
    primary = (
        mean_leap <= 0.25
        and mean_rest >= 2
        and mel_m >= 18
        and tes_ok == n
        and n == 20
    )
    secondary_fail = []
    if mean_mel < 8:
        secondary_fail.append("mean melody notes < 8")
    if sparse >= 8:
        secondary_fail.append(f"sparse <4 melody notes {sparse}/20")
    if mean_tv < 0.15:
        secondary_fail.append(f"diversity TV {mean_tv:.3f} < 0.15")
    return {
        "pitchTemperature": pitch_temperature,
        "temperatureNonPitch": 1.0,
        "n": n,
        "meanMelodyLeapRate": mean_leap,
        "pooledMelodyLeapRate": leap_n / max(1, int_n),
        "meanRestEvents": mean_rest,
        "melodyModelGenerated": f"{mel_m}/{n}",
        "bassModelGenerated": f"{bass_m}/{n}",
        "chordsModelGenerated": f"{chord_m}/{n}",
        "fallbackPct": fallback / max(1, n),
        "meanMelodyNotesTes1": mean_mel,
        "meanChordNotesTes1": sum(int(r.get("chordNotesTes1") or 0) for r in rows) / max(1, n),
        "sparseMelodyLt4": sparse,
        "tesOk": tes_ok,
        "meanMs": mean_ms,
        "diversityMeanTv": mean_tv,
        "meanMelodyPcEntropy": mean_ent,
        "primaryPass": primary,
        "secondaryFail": secondary_fail,
        "balancedPass": primary and not secondary_fail,
        "rows": [
            {
                k: r[k]
                for k in (
                    "seed",
                    "ms",
                    "tesOk",
                    "restEvents",
                    "melodyNotesTes1",
                    "bassNotesTes1",
                    "chordNotesTes1",
                    "melodyLeapRate",
                    "melodySource",
                    "bassFromModel",
                    "chordsFromModel",
                    "melodyFallbackReason",
                )
                if k in r
            }
            for r in rows
        ],
        "diversityMelodyNotes": [d["melodyNotesTes1"] for d in div_rows],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--ckpt",
        default=str(ROOT / "outputs" / "tansen" / "exp_real_v1_d3" / "tansen-1.0.0.pt"),
    )
    parser.add_argument(
        "--data",
        default=str(ROOT / "outputs" / "datasets" / "tansen_tes1_d3"),
    )
    parser.add_argument(
        "--out",
        default=str(ROOT / "outputs" / "eval" / "tansen_d3_pitch_temp"),
    )
    parser.add_argument("--pitch-temps", default="1.0,0.8,0.7,0.6,0.5")
    parser.add_argument("--n", type=int, default=20)
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    ckpt = Path(args.ckpt)
    if not ckpt.is_file():
        print("no checkpoint", ckpt)
        return 1
    temps = [float(x.strip()) for x in args.pitch_temps.split(",") if x.strip()]
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    t_load = time.perf_counter()
    model, info = load_sidecar_model(ckpt, vocab_size=15000, device=device)
    load_ms = (time.perf_counter() - t_load) * 1000
    test = json.loads((Path(args.data) / "test.json").read_text())["examples"]
    plans = [e["plan"] for e in test if e.get("plan")][: args.n]
    protocols = []
    for pt in temps:
        print(f"protocol pitch_temperature={pt}", flush=True)
        rows = []
        for i, plan in enumerate(plans):
            seed = 1000 + i
            rec = tes1_generate(
                model,
                plan,
                seed,
                device,
                temperature=1.0,
                pitch_temperature=pt,
            )
            rec["seed"] = seed
            rec.pop("steps", None)
            rows.append(rec)
        div = [
            tes1_generate(
                model,
                plans[0],
                2000 + s,
                device,
                temperature=1.0,
                pitch_temperature=pt,
            )
            for s in range(8)
        ]
        protocols.append(summarize_protocol(rows, div, pitch_temperature=pt))

    a = protocols[0] if protocols else {}
    if a:
        a_ms = float(a.get("meanMs") or 0)
        for p in protocols:
            if a_ms > 0 and float(p.get("meanMs") or 0) > 2 * a_ms:
                p.setdefault("secondaryFail", []).append("mean gen time > 2x protocol A")
                p["balancedPass"] = bool(p.get("primaryPass")) and not p["secondaryFail"]

    winners = [p["pitchTemperature"] for p in protocols if p.get("balancedPass")]
    interpretation = (
        "structure not recoverable by pitch temperature alone"
        if not any(p.get("primaryPass") for p in protocols)
        else (
            f"highest passing pitch_temperature={max(winners)}"
            if winners
            else "primary pass exists but secondary fail (sparsity or diversity)"
        )
    )
    sweep = {
        "checkpoint": str(ckpt),
        "loadInfo": info,
        "loadMs": round(load_ms, 2),
        "device": device,
        "d3HoldoutBaseline": D3_HOLDOUT_BASELINE,
        "d3DatasetAudit": D3_DATASET_AUDIT,
        "protocols": protocols,
        "winnersHighestTemp": max(winners) if winners else None,
        "interpretation": interpretation,
    }
    (out / "sweep.json").write_text(json.dumps(sweep, indent=2, default=str) + "\n")
    lines = [
        "# Tansen d3 — pitch-temperature sampling ablation",
        "",
        f"Checkpoint: `{ckpt}`",
        f"Device: {device}. Loaded in {load_ms:.1f} ms. No retraining.",
        "",
        "## Frozen baselines (not re-generated here)",
        "",
        "d3 best holdout (temperature 1.0 all fields): leap "
        f"{D3_HOLDOUT_BASELINE['meanMelodyLeapRate']:.3f}, REST "
        f"{D3_HOLDOUT_BASELINE['meanRestEvents']}, melody "
        f"{D3_HOLDOUT_BASELINE['melodyModelGenerated']}, fallback "
        f"{D3_HOLDOUT_BASELINE['fallbackPct']}, melody notes "
        f"{D3_HOLDOUT_BASELINE['meanMelodyNotesTes1']}.",
        "",
        "d3 dataset audit: REST "
        f"{D3_DATASET_AUDIT['meanRestEvents']:.1f}, leap "
        f"{D3_DATASET_AUDIT['largeIntervalRate']:.3f}, melody notes "
        f"{D3_DATASET_AUDIT['meanMelodyNotes']:.1f}, chord notes "
        f"{D3_DATASET_AUDIT['meanChordNotes']:.1f}.",
        "",
        "## Sweep (non-pitch temperature = 1.0, top_k = 50)",
        "",
        "| pitch_T | leap mean | leap pooled | REST | melody own | bass | chords | fallback | mel notes | chords notes | sparse<4 | TES-1 ok | TV | PC H | mean ms | primary | secondary fail |",
        "| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |",
    ]
    for p in protocols:
        sf = "; ".join(p.get("secondaryFail") or []) or "none"
        lines.append(
            "| {pitchTemperature} | {meanMelodyLeapRate:.3f} | {pooledMelodyLeapRate:.3f} | "
            "{meanRestEvents:.2f} | {melodyModelGenerated} | {bassModelGenerated} | "
            "{chordsModelGenerated} | {fallbackPct:.0%} | {meanMelodyNotesTes1:.1f} | "
            "{meanChordNotesTes1:.1f} | {sparseMelodyLt4}/20 | {tesOk}/20 | "
            "{diversityMeanTv:.3f} | {meanMelodyPcEntropy:.3f} | {meanMs:.0f} | "
            "{pp} | {sf} |".format(
                pp="PASS" if p.get("primaryPass") else "FAIL",
                sf=sf,
                **p,
            )
        )
    lines.extend(
        [
            "",
            "## Gates",
            "",
            "Primary: leap ≤ 0.25, REST ≥ 2, melody ownership ≥ 18/20, TES-1 validity 20/20.",
            "Secondary fail: mean melody notes < 8, or sparse (<4 notes) ≥ 8/20, or TV < 0.15, or time > 2× protocol A.",
            "",
            f"Highest balanced pass: {sweep['winnersHighestTemp']}",
            "",
            "## Interpretation",
            "",
            interpretation,
            "",
        ]
    )
    (out / "report.md").write_text("\n".join(lines) + "\n")
    print(json.dumps({k: sweep[k] for k in ("winnersHighestTemp", "interpretation", "device")}, indent=2))
    print("wrote", out / "sweep.json")
    print("wrote", out / "report.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
