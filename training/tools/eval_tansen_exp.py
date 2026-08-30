#!/usr/bin/env python3
"""Hold-out eval for a research Tansen checkpoint. Does not change product defaults."""

from __future__ import annotations

import argparse
import json
import math
import resource
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import torch

from evaluation.metrics.decoded import document_music_metrics
from generation.assemble import assemble_corpus_document
from generation.production_plan import production_plan_to_request
from generation.sidecar_load import load_sidecar_model
from generation.tansen_control import tansen_control_from_plan
from generation.tes1 import EVENT_REST, notes_by_role, validate_tes1_steps
from generation import generate_project


def tv(a: list[int], b: list[int]) -> float:
    ca, cb = Counter(a), Counter(b)
    keys = set(ca) | set(cb)
    na, nb = max(1, sum(ca.values())), max(1, sum(cb.values()))
    return 0.5 * sum(abs(ca[k] / na - cb[k] / nb) for k in keys)


def melody_leap_rate(pitches: list[int]) -> float:
    if len(pitches) < 2:
        return 0.0
    leaps = sum(1 for a, b in zip(pitches, pitches[1:]) if abs(b - a) >= 7)
    return leaps / (len(pitches) - 1)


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


def tes1_generate(
    model,
    plan,
    seed: int,
    device: str,
    max_new: int = 256,
    *,
    temperature: float = 1.0,
    pitch_temperature: float | None = None,
):
    torch.manual_seed(seed)
    packed = tansen_control_from_plan(plan)
    ctrl = torch.tensor([packed["control"]], dtype=torch.float32, device=device)
    g = torch.tensor([packed["genre_id"]], dtype=torch.long, device=device)
    mo = torch.tensor([packed["mood_id"]], dtype=torch.long, device=device)
    k = torch.tensor([packed["key_id"]], dtype=torch.long, device=device)
    t0 = time.perf_counter()
    steps = model.generate_from_plan(
        plan,
        control=ctrl,
        genre_id=g,
        mood_id=mo,
        key_id=k,
        max_new_tokens=max_new,
        temperature=temperature,
        pitch_temperature=pitch_temperature,
    )
    ms = (time.perf_counter() - t0) * 1000
    ok, err = validate_tes1_steps(steps)
    by = notes_by_role(steps)
    req = production_plan_to_request(plan)
    doc = assemble_corpus_document(req, tes1_steps=steps, production_plan=plan, arrangement_seed=seed)
    pf = (doc.get("extensions") or {}).get("projectFoundation") or {}
    mel = by.get("melody") or []
    pitches = [n.pitch for n in mel]
    n_int = max(0, len(pitches) - 1)
    leap_n = sum(1 for a, b in zip(pitches, pitches[1:]) if abs(b - a) >= 7)
    return {
        "ms": round(ms, 2),
        "tesOk": ok,
        "tesErr": err,
        "tesLen": len(steps),
        "restEvents": sum(1 for s in steps if s[0] == EVENT_REST),
        "melodyNotesTes1": len(mel),
        "bassNotesTes1": len(by.get("bass") or []),
        "chordNotesTes1": len(by.get("chords") or []),
        "melodyLeapRate": melody_leap_rate(pitches),
        "melodyLeapCount": leap_n,
        "melodyIntervalCount": n_int,
        "melodySource": pf.get("melodySource"),
        "bassFromModel": pf.get("bassFromModel"),
        "chordsFromModel": pf.get("chordsFromModel"),
        "drumsSource": pf.get("drumsSource"),
        "generationSource": pf.get("generationSource"),
        "melodyFallbackReason": pf.get("melodyFallbackReason"),
        "decoded": document_music_metrics(doc),
        "pc": [n.pitch % 12 for n in mel],
        "steps": steps,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--ckpt",
        default=str(ROOT / "outputs" / "tansen" / "exp_real_v1" / "tansen-1.0.0.pt"),
    )
    parser.add_argument(
        "--data",
        default=str(ROOT / "outputs" / "datasets" / "tansen_tes1_d2"),
    )
    parser.add_argument(
        "--out",
        default=str(ROOT / "outputs" / "eval" / "tansen_exp_real_v1"),
    )
    parser.add_argument("--n", type=int, default=20)
    parser.add_argument("--temperature", type=float, default=1.0)
    parser.add_argument("--pitch-temperature", type=float, default=None)
    args = parser.parse_args()
    OUT = Path(args.out)
    DATA = Path(args.data)
    ckpt = Path(args.ckpt)
    OUT.mkdir(parents=True, exist_ok=True)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    if not ckpt.is_file():
        print("no checkpoint", ckpt)
        return 1
    t_load = time.perf_counter()
    model, info = load_sidecar_model(ckpt, vocab_size=15000, device=device)
    load_ms = (time.perf_counter() - t_load) * 1000
    test = json.loads((DATA / "test.json").read_text())["examples"]
    plans = [e["plan"] for e in test if e.get("plan")][: args.n]
    rows = []
    for i, plan in enumerate(plans):
        seed = 1000 + i
        rec = tes1_generate(
            model,
            plan,
            seed,
            device,
            temperature=args.temperature,
            pitch_temperature=args.pitch_temperature,
        )
        rec["seed"] = seed
        rec["plan"] = {
            "genre": plan.get("genre"),
            "key": plan.get("key"),
            "tempoBpm": plan.get("tempoBpm"),
            "bars": plan.get("bars"),
            "mood": plan.get("mood"),
            "progression": (plan.get("harmony") or {}).get("progression"),
        }
        rec.pop("steps", None)
        rows.append(rec)

    n = len(rows)
    mel_m = sum(1 for r in rows if r.get("melodySource") == "model_generated")
    bass_m = sum(1 for r in rows if r.get("bassFromModel"))
    chord_m = sum(1 for r in rows if r.get("chordsFromModel"))
    fallback = sum(1 for r in rows if r.get("melodySource") != "model_generated")
    tes_mel = [r["melodyNotesTes1"] for r in rows]
    tes_ok = sum(1 for r in rows if r.get("tesOk"))

    div_plan = plans[0]
    div = [
        tes1_generate(
            model,
            div_plan,
            2000 + s,
            device,
            temperature=args.temperature,
            pitch_temperature=args.pitch_temperature,
        )
        for s in range(8)
    ]
    pcs = [d["pc"] for d in div]
    tvs = []
    for i in range(len(pcs)):
        for j in range(i + 1, len(pcs)):
            tvs.append(tv(pcs[i], pcs[j]))
    mean_tv = sum(tvs) / max(1, len(tvs))

    base = {
        "schemaVersion": "1.0.0",
        "genre": "pop",
        "mood": "chill",
        "tempoBpm": 100,
        "key": "C major",
        "bars": 8,
        "energy": 0.5,
        "noteDensity": 0.5,
        "structure": [{"section": "verse", "bars": 4}, {"section": "chorus", "bars": 4}],
        "harmony": {"progression": ["C", "G", "Am", "F"], "rhythmPattern": "bar"},
        "tracks": [{"type": "bass"}, {"type": "chords"}, {"type": "melody"}],
    }
    cond = {}
    pairs = {
        "bpm": ({**base, "tempoBpm": 80}, {**base, "tempoBpm": 120}),
        "key": ({**base, "key": "C major"}, {**base, "key": "D major"}),
        "mood": ({**base, "mood": "chill"}, {**base, "mood": "energetic"}),
        "genre": ({**base, "genre": "pop"}, {**base, "genre": "cinematic"}),
        "energy": ({**base, "energy": 0.2}, {**base, "energy": 0.9}),
    }
    for name, (a, b) in pairs.items():
        ra = tes1_generate(
            model, a, 7, device, temperature=args.temperature, pitch_temperature=args.pitch_temperature
        )
        rb = tes1_generate(
            model, b, 7, device, temperature=args.temperature, pitch_temperature=args.pitch_temperature
        )
        cond[name] = {
            "tv_tes1_melody_pc": tv(ra["pc"], rb["pc"]),
            "melNotesA": ra["melodyNotesTes1"],
            "melNotesB": rb["melodyNotesTes1"],
            "srcA": ra["melodySource"],
            "srcB": rb["melodySource"],
            "noteCountA": ra["decoded"]["noteCount"],
            "noteCountB": rb["decoded"]["noteCount"],
        }

    recipe = generate_project(plans[0], model=None, production_plan=plans[0], seed=42)
    tans = tes1_generate(
        model,
        plans[0],
        42,
        device,
        temperature=args.temperature,
        pitch_temperature=args.pitch_temperature,
    )
    rpf = (recipe.get("extensions") or {}).get("projectFoundation") or {}

    t0 = time.perf_counter()
    tes1_generate(
        model,
        plans[0],
        1,
        device,
        temperature=args.temperature,
        pitch_temperature=args.pitch_temperature,
    )
    warm = (time.perf_counter() - t0) * 1000

    report = {
        "checkpoint": str(ckpt),
        "loadInfo": info,
        "loadMs": round(load_ms, 2),
        "device": device,
        "n": n,
        "tesOk": tes_ok,
        "melodyModelGenerated": f"{mel_m}/{n}",
        "bassModelGenerated": f"{bass_m}/{n}",
        "chordsModelGenerated": f"{chord_m}/{n}",
        "fallbackPct": fallback / max(1, n),
        "melodyNotesTes1": tes_mel,
        "meanMelodyNotesTes1": sum(tes_mel) / max(1, n),
        "meanBassNotesTes1": sum(r["bassNotesTes1"] for r in rows) / max(1, n),
        "meanChordNotesTes1": sum(r["chordNotesTes1"] for r in rows) / max(1, n),
        "meanRestEvents": sum(r["restEvents"] for r in rows) / max(1, n),
        "meanMelodyLeapRate": sum(r["melodyLeapRate"] for r in rows) / max(1, n),
        "pooledMelodyLeapRate": sum(int(r.get("melodyLeapCount") or 0) for r in rows)
        / max(1, sum(int(r.get("melodyIntervalCount") or 0) for r in rows)),
        "sparseMelodyLt4": sum(1 for r in rows if int(r.get("melodyNotesTes1") or 0) < 4),
        "meanMelodyPcEntropy": sum(pc_entropy(r.get("pc") or []) for r in rows) / max(1, n),
        "meanTesLen": sum(r["tesLen"] for r in rows) / max(1, n),
        "meanMs": sum(r["ms"] for r in rows) / max(1, n),
        "rows": rows,
        "diversityMeanTv": mean_tv,
        "diversityMelodyNotes": [d["melodyNotesTes1"] for d in div],
        "conditioningTes1": cond,
        "recipeVs": {
            "recipeMelodySource": rpf.get("melodySource"),
            "recipeNotes": document_music_metrics(recipe)["noteCount"],
            "tansenMelodySource": tans["melodySource"],
            "tansenTes1Melody": tans["melodyNotesTes1"],
            "tansenDecodedNotes": tans["decoded"]["noteCount"],
        },
        "warmMs": round(warm, 2),
        "rssMb": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024 * 1024),
        "ckptBytes": ckpt.stat().st_size,
    }
    (OUT / "holdout.json").write_text(json.dumps(report, indent=2, default=str) + "\n")
    print(json.dumps({k: report[k] for k in (
        "melodyModelGenerated", "bassModelGenerated", "chordsModelGenerated",
        "fallbackPct", "meanMelodyNotesTes1", "meanChordNotesTes1",
        "meanRestEvents", "meanMelodyLeapRate", "pooledMelodyLeapRate",
        "sparseMelodyLt4", "meanMelodyPcEntropy", "diversityMeanTv",
        "loadMs", "warmMs", "device",
    )}, indent=2))
    print("wrote", OUT / "holdout.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
