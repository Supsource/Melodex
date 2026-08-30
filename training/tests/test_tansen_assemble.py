"""Hybrid assemble: TES-1 melody/bass/chords, drum recipes."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.assemble import assemble_corpus_document
from generation.melody_decode import MelodyNote
from generation.structured_request import StructuredGenerationRequest
from generation.tes1 import encode_tes1_document


def test_tes1_assemble_keeps_drum_recipes() -> None:
    melody = [MelodyNote(pitch=72, velocity=90, start_tick=0, duration_ticks=240)]
    bass = [MelodyNote(pitch=36, velocity=100, start_tick=0, duration_ticks=480)]
    chords = [MelodyNote(pitch=60, velocity=70, start_tick=0, duration_ticks=480)]
    steps = encode_tes1_document(melody=melody, bass=bass, chords=chords, include_prefix=True)
    req = StructuredGenerationRequest(
        genre="lofi",
        mood="chill",
        bars=8,
        key="A minor",
        tempo_bpm=90,
    )
    plan = {
        "schemaVersion": "1.0.0",
        "bars": 8,
        "tempoBpm": 90,
        "key": "A minor",
        "genre": "lofi",
        "structure": [{"section": "verse", "bars": 8}],
        "tracks": [
            {"type": "drums"},
            {"type": "bass"},
            {"type": "chords"},
            {"type": "melody"},
        ],
        "harmony": {"progression": ["Am", "F", "C", "G"]},
    }
    doc = assemble_corpus_document(req, tes1_steps=steps, production_plan=plan, arrangement_seed=1)
    pf = (doc.get("extensions") or {}).get("projectFoundation") or {}
    assert pf.get("melodySource") == "model_generated"
    assert pf.get("bassFromModel") is True
    assert pf.get("chordsFromModel") is True
    assert pf.get("drumsSource") == "recipe"
    assert pf.get("generationSource") == "tansen"
    track_types = [t.get("name") or t.get("id") for t in (doc.get("tracks") or [])]
    assert any("drum" in str(n).lower() or "kit" in str(n).lower() for n in track_types)
    drum_notes = []
    tracks = {t["id"]: t for t in doc["tracks"]}
    for clip in doc.get("clips") or []:
        tr = tracks.get(clip.get("trackId")) or {}
        name = str(tr.get("name") or "").lower()
        role = str(tr.get("role") or "").lower()
        if "drum" in name or "kit" in name or "drum" in role:
            content = clip.get("content") or {}
            drum_notes.extend(content.get("notes") or [])
    assert len(drum_notes) > 0
