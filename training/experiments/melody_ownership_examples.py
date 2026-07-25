#!/usr/bin/env python3
"""
Sprint 3 — before/after melody ownership examples.

Compares legacy compose_phrased_melody rewrite vs current assemble (model-owned).
Writes listen-ready CorpusDocument JSON pairs + a short REPORT.md.
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.assemble import assemble_corpus_document
from generation.melody_decode import MelodyNote, encode_melody_event_type_ids, resolve_model_melody
from generation.phrase_intelligence import compose_phrased_melody
from generation.structured_request import StructuredGenerationRequest

PROMPTS = [
    {
        "id": "chill_lofi",
        "prompt": "chill lofi beat",
        "seed": [
            MelodyNote(69, 78, 0, 240),
            MelodyNote(72, 82, 360, 240),
            MelodyNote(76, 70, 720, 480),
            MelodyNote(74, 75, 1440, 240),
            MelodyNote(72, 72, 1800, 360),
            MelodyNote(69, 68, 2400, 480),
            MelodyNote(67, 80, 3360, 240),
            MelodyNote(69, 85, 3840, 720),
        ],
    },
    {
        "id": "emotional_piano",
        "prompt": "emotional piano ballad",
        "seed": [
            MelodyNote(60, 70, 0, 480),
            MelodyNote(64, 74, 480, 360),
            MelodyNote(67, 78, 960, 720),
            MelodyNote(65, 72, 1920, 480),
            MelodyNote(62, 68, 2520, 360),
            MelodyNote(60, 65, 3120, 960),
        ],
    },
    {
        "id": "synthwave",
        "prompt": "synthwave",
        "seed": [
            MelodyNote(72, 100, 0, 120),
            MelodyNote(75, 95, 240, 120),
            MelodyNote(79, 105, 480, 240),
            MelodyNote(77, 90, 960, 120),
            MelodyNote(75, 88, 1200, 120),
            MelodyNote(72, 92, 1440, 480),
            MelodyNote(84, 110, 2400, 120),
            MelodyNote(79, 100, 2640, 360),
            MelodyNote(77, 95, 3360, 480),
            MelodyNote(72, 90, 4320, 720),
        ],
    },
]


def _plan(prompt: str) -> dict:
    return {
        "schemaVersion": "1.0.0",
        "prompt": prompt,
        "genre": "lofi",
        "mood": "chill",
        "tempoBpm": 90,
        "key": "A minor",
        "bars": 8,
        "energy": 0.4,
        "structure": [{"section": "verse", "bars": 8}],
        "harmony": {"progression": ["Am7", "Dm7"], "rhythmPattern": "laid-back"},
        "expressive": {"phraseLengthBars": 2},
        "tracks": [
            {"type": "drums"},
            {"type": "bass"},
            {"type": "chords"},
            {"type": "pads"},
            {"type": "melody"},
        ],
    }


def _abs_lead(doc: dict) -> list[dict]:
    lead_ids = {
        t["id"] for t in doc["tracks"] if t.get("role") in ("role.lead", "role.melody")
    }
    out: list[dict] = []
    for clip in doc["clips"]:
        if clip["trackId"] not in lead_ids:
            continue
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        base = int(clip.get("startTick") or 0)
        for n in content.get("notes") or []:
            out.append(
                {
                    "pitch": int(n["pitch"]),
                    "velocity": int(n["velocity"]),
                    "startTick": base + int(n["startTick"]),
                    "durationTicks": int(n["durationTicks"]),
                }
            )
    return sorted(out, key=lambda x: (x["startTick"], x["pitch"]))


def _legacy_doc(req: StructuredGenerationRequest, plan: dict, seed: list[MelodyNote]) -> dict:
    """Simulate pre-Sprint-3 assemble: phrase rewrite on model notes."""
    phrased, _, meta = compose_phrased_melody(seed, bars=8, phrase_length_bars=2)
    # Build full doc via current assemble, then overwrite lead notes with phrased
    ids = encode_melody_event_type_ids(seed)
    doc = assemble_corpus_document(req, production_plan=plan, melody_type_ids=ids)
    lead_id = next(t["id"] for t in doc["tracks"] if t["role"] == "role.lead")
    # Replace lead clips with a single clip of phrased notes
    other = [c for c in doc["clips"] if c["trackId"] != lead_id]
    notes = [
        n.to_corpus_note(f"nte.melody.m18.{i}", channel=0)
        for i, n in enumerate(phrased)
    ]
    length = int(doc["timeline"]["lengthTicks"])
    lead_clip = {
        "id": "clp.lead.legacy",
        "trackId": lead_id,
        "startTick": 0,
        "lengthTicks": length,
        "kind": "midi",
        "name": "Lead (legacy phrase rewrite)",
        "content": {"kind": "midi", "notes": notes},
    }
    doc["clips"] = other + [lead_clip]
    pf = doc["extensions"]["projectFoundation"]
    pf["melodySource"] = "model_generated"
    pf["phraseIntelligence"] = {
        "version": 1,
        "form": meta,
        "legacy": True,
        "note": "Simulated pre-Sprint-3 compose_phrased_melody rewrite",
    }
    return doc


def main() -> None:
    out = (
        ROOT
        / "outputs"
        / "experiments"
        / "melody_ownership"
        / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    )
    before_dir = out / "before"
    after_dir = out / "after"
    before_dir.mkdir(parents=True, exist_ok=True)
    after_dir.mkdir(parents=True, exist_ok=True)

    rows = []
    for case in PROMPTS:
        req = StructuredGenerationRequest(
            genre="lofi",
            mood="chill",
            bars=8,
            key="A minor",
            energy=0.4,
            prompt=case["prompt"],
        )
        plan = _plan(case["prompt"])
        seed = case["seed"]
        decoded = resolve_model_melody(encode_melody_event_type_ids(seed), bars=8)
        assert decoded.valid

        before = _legacy_doc(req, plan, seed)
        after = assemble_corpus_document(
            req,
            production_plan=plan,
            melody_type_ids=encode_melody_event_type_ids(seed),
        )
        b_notes = _abs_lead(before)
        a_notes = _abs_lead(after)
        seed_t = [
            {
                "pitch": n.pitch,
                "velocity": n.velocity,
                "startTick": n.start_tick,
                "durationTicks": n.duration_ticks,
            }
            for n in seed
        ]

        (before_dir / f"{case['id']}.json").write_text(
            json.dumps(
                {
                    "prompt": case["prompt"],
                    "label": "before_phrase_rewrite",
                    "document": before,
                    "leadNotes": b_notes,
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        (after_dir / f"{case['id']}.json").write_text(
            json.dumps(
                {
                    "prompt": case["prompt"],
                    "label": "after_model_owned",
                    "document": after,
                    "leadNotes": a_notes,
                    "matchesDecodedSeed": a_notes == seed_t,
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        rows.append(
            {
                "id": case["id"],
                "prompt": case["prompt"],
                "seedNoteCount": len(seed),
                "beforeNoteCount": len(b_notes),
                "afterNoteCount": len(a_notes),
                "afterMatchesSeed": a_notes == seed_t,
                "beforeChangedPitchOrTiming": b_notes != seed_t,
            }
        )

    ownership = {
        "pitch": "Model",
        "rhythm": "Model",
        "duration": "Model",
        "velocity": "Model",
        "phraseShape": "Model",
        "validation": "Rule-based",
        "repair": "Rule-based",
        "melodyAttributeOwnershipPct": 100,
        "note": (
            "On model_generated success path after Sprint 3. "
            "fallback_template path still uses handwritten lead + phrase rewrite."
        ),
    }

    report = [
        "# Sprint 3 — Melody Ownership",
        "",
        f"Generated: `{datetime.now(timezone.utc).isoformat()}`",
        "",
        "## What was removed",
        "",
        "On the **model_generated** success path, assemble no longer calls "
        "`compose_phrased_melody`. Decoded + validated melody events are written "
        "to CorpusDocument lead clips unchanged (clip packaging only remaps "
        "ticks relative to clip start).",
        "",
        "## Ownership (success path)",
        "",
        "| Attribute | Owner |",
        "|---|---|",
    ]
    for k, v in ownership.items():
        if k.endswith("Pct") or k == "note":
            continue
        report.append(f"| {k} | {v} |")
    report.extend(
        [
            "",
            f"**Melody musical-attribute ownership: {ownership['melodyAttributeOwnershipPct']}%** "
            "(pitch, rhythm, duration, velocity, phrase shape).",
            "",
            "## Before / after examples",
            "",
            "Open paired JSON under `before/` vs `after/` in Melodex for listening.",
            "",
        ]
    )
    for r in rows:
        report.append(
            f"- **{r['prompt']}** (`{r['id']}`): "
            f"seed={r['seedNoteCount']} → before={r['beforeNoteCount']} "
            f"(rewrite {'yes' if r['beforeChangedPitchOrTiming'] else 'no'}) → "
            f"after={r['afterNoteCount']} "
            f"(matches seed={'yes' if r['afterMatchesSeed'] else 'no'})"
        )
    report.extend(
        [
            "",
            "## Files",
            "",
            f"- `{before_dir}`",
            f"- `{after_dir}`",
            "",
        ]
    )
    (out / "REPORT.md").write_text("\n".join(report) + "\n", encoding="utf-8")
    (out / "ownership.json").write_text(
        json.dumps({"ownership": ownership, "cases": rows}, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"[melody_ownership] wrote {out / 'REPORT.md'}")
    for r in rows:
        print(
            f"  {r['id']}: afterMatchesSeed={r['afterMatchesSeed']} "
            f"beforeChanged={r['beforeChangedPitchOrTiming']}"
        )


if __name__ == "__main__":
    main()
