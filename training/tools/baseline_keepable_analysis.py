#!/usr/bin/env python3
"""
Phase 0 baseline: assemble ≥100 keepable-arrangement projects and run Failure Analyzer.

Does not require a trained checkpoint — uses densified melody event fixtures.
Writes CSV under outputs/analysis/.
"""

from __future__ import annotations

import json
import random
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from analysis.musical_failure_analyzer import (
    analysis_to_flat_row,
    analyze_document,
    summarize_failure_patterns,
    write_analyses_csv,
    write_pattern_summary_csv,
)
from generation.assemble import assemble_corpus_document
from generation.melody_decode import MelodyNote, encode_melody_event_type_ids
from generation.structured_request import StructuredGenerationRequest

PROMPTS = [
    ("chill lofi beat", "lofi", "chill", "A minor", 85),
    ("emotional piano ballad", "ballad", "emotional", "C major", 72),
    ("synthwave", "synthwave", "energetic", "F minor", 110),
    ("ambient soundtrack", "ambient", "chill", "D minor", 70),
    ("jazz trio", "jazz", "chill", "Bb major", 110),
    ("pop song", "pop", "energetic", "G major", 118),
    ("dark techno", "techno", "dark", "A minor", 128),
    ("house groove", "house", "happy", "C minor", 122),
]


def _seed_notes(rng: random.Random, bars: int) -> list[MelodyNote]:
    n = max(8, bars * 2)
    notes: list[MelodyNote] = []
    t = 0
    motif = [60 + rng.randint(0, 7), 64, 67, 65]
    for i in range(n):
        pitch = motif[i % len(motif)] + (2 if i >= n // 2 and rng.random() < 0.3 else 0)
        dur = 120 * rng.choice([1, 2, 2, 3, 4])
        notes.append(MelodyNote(pitch, 70 + rng.randint(0, 30), t, dur))
        t += 120 * rng.choice([1, 2, 2, 3])
        if t >= bars * 480 * 4:
            break
    return notes


def main() -> int:
    n = 120
    out_dir = ROOT / "outputs" / "analysis" / "baseline_keepable"
    docs_dir = out_dir / "projects"
    docs_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    for i in range(n):
        rng = random.Random(10_000 + i)
        prompt, genre, mood, key, bpm = PROMPTS[i % len(PROMPTS)]
        bars = rng.choice([8, 8, 12, 16])
        structure = [
            {"section": "intro", "bars": max(2, bars // 4)},
            {"section": "verse", "bars": bars // 2},
            {"section": "chorus", "bars": bars - max(2, bars // 4) - bars // 2},
        ]
        if structure[-1]["bars"] <= 0:
            structure[-1]["bars"] = 2
            structure[1]["bars"] = bars - structure[0]["bars"] - 2
        plan = {
            "schemaVersion": "1.0.0",
            "prompt": prompt,
            "genre": genre,
            "mood": mood,
            "tempoBpm": bpm,
            "key": key,
            "bars": bars,
            "energy": rng.uniform(0.3, 0.85),
            "structure": structure,
            "harmony": {
                "progression": rng.choice(
                    [
                        ["Am", "Dm", "G", "C"],
                        ["C", "G", "Am", "F"],
                        ["Fm", "Db", "Eb", "Cm"],
                        ["i", "bVII", "bVI", "bVII"],
                    ]
                ),
                "rhythmPattern": rng.choice(["sustain", "stab", "arpeggio", "laid-back"]),
            },
            "tracks": [
                {"type": "drums"},
                {"type": "bass"},
                {"type": "chords"},
                {"type": "pads"},
                {"type": "melody"},
            ],
        }
        req = StructuredGenerationRequest(
            genre=genre,
            mood=mood,
            bars=bars,
            key=key,
            energy=float(plan["energy"]),
            tempo_bpm=float(bpm),
            prompt=prompt,
        )
        seed = _seed_notes(rng, bars)
        melody_ids = encode_melody_event_type_ids(seed)
        # Optional bass events (half the time) for Phase 3 path
        bass_ids = None
        if rng.random() < 0.5:
            bass_seed = [
                MelodyNote(36 + (n.pitch % 12), n.velocity, n.start_tick, n.duration_ticks)
                for n in seed[::2]
            ]
            bass_ids = encode_melody_event_type_ids(bass_seed)
        doc = assemble_corpus_document(
            req,
            production_plan=plan,
            melody_type_ids=melody_ids,
            bass_type_ids=bass_ids,
        )
        path = docs_dir / f"gen_{i:04d}.json"
        path.write_text(
            json.dumps({"prompt": prompt, "document": doc}, indent=2) + "\n",
            encoding="utf-8",
        )
        analysis = analyze_document(
            doc, project_id=str(doc.get("id") or path.stem), meta={"prompt": prompt, "sourcePath": str(path)}
        )
        rows.append(analysis_to_flat_row(analysis))

    csv_path = out_dir / "failure_metrics.csv"
    write_analyses_csv(rows, csv_path)
    patterns = summarize_failure_patterns(rows)
    write_pattern_summary_csv(patterns, out_dir / "failure_patterns.csv")
    summary = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "projectCount": len(rows),
        "patterns": patterns,
        "wallOfSoundRate": next((p["rate"] for p in patterns if p["flag"] == "wall_of_sound"), 0),
        "staticHarmonyRate": next((p["rate"] for p in patterns if p["flag"] == "static_harmony"), 0),
        "noMotifRepeatRate": next((p["rate"] for p in patterns if p["flag"] == "no_motif_repeat"), 0),
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(f"[baseline] wrote {csv_path} ({len(rows)} projects)")
    print(f"[baseline] wall_of_sound={summary['wallOfSoundRate']} static_harmony={summary['staticHarmonyRate']} no_motif_repeat={summary['noMotifRepeatRate']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
