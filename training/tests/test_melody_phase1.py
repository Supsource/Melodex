"""Milestone 17 Phase 1 — model-driven melody event decode tests."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.assemble import assemble_corpus_document
from generation.melody_decode import (
    MelodyNote,
    encode_melody_event_type_ids,
    resolve_model_melody,
    validate_melody_notes,
)
from generation.structured_request import StructuredGenerationRequest


def test_roundtrip_encode_decode_validate():
    notes = [
        MelodyNote(pitch=60, velocity=90, start_tick=0, duration_ticks=240),
        MelodyNote(pitch=64, velocity=80, start_tick=480, duration_ticks=480),
        MelodyNote(pitch=67, velocity=70, start_tick=960, duration_ticks=240),
    ]
    ids = encode_melody_event_type_ids(notes)
    result = resolve_model_melody(ids, bars=8)
    assert result.valid
    assert result.source == "model_generated"
    assert len(result.notes) == 3
    assert result.notes[0].pitch == 60
    assert result.notes[1].start_tick == 480
    assert result.notes[2].duration_ticks == 240


def test_reject_zero_notes():
    result = validate_melody_notes([], bars=8)
    assert not result.valid
    assert result.reason == "zero_notes"


def test_reject_impossible_pitch():
    result = validate_melody_notes(
        [MelodyNote(pitch=200, velocity=80, start_tick=0, duration_ticks=240)],
        bars=8,
    )
    assert not result.valid
    assert result.reason and "impossible_pitch" in result.reason


def test_reject_impossible_duration():
    result = validate_melody_notes(
        [MelodyNote(pitch=60, velocity=80, start_tick=0, duration_ticks=0)],
        bars=8,
    )
    assert not result.valid
    assert result.reason and "impossible_duration" in result.reason


def test_assemble_model_melody_other_tracks_rule():
    req = StructuredGenerationRequest(
        genre="synthwave",
        mood="energetic",
        energy=0.7,
        bars=8,
        key="A minor",
        prompt="synthwave with lead",
    )
    plan = {
        "genre": "synthwave",
        "mood": "energetic",
        "bars": 8,
        "key": "A minor",
        "structure": [{"section": "verse", "bars": 8}],
        "harmony": {"progression": ["Am", "F"], "rhythmPattern": "drive"},
        "tracks": [
            {"type": "drums"},
            {"type": "bass"},
            {"type": "chords"},
            {"type": "pads"},
            {"type": "melody"},
        ],
    }
    seed = [
        MelodyNote(72, 100, 0, 240),
        MelodyNote(74, 90, 480, 240),
        MelodyNote(76, 95, 960, 480),
    ]
    melody_ids = encode_melody_event_type_ids(seed)
    doc = assemble_corpus_document(
        req,
        production_plan=plan,
        melody_type_ids=melody_ids,
    )
    pf = doc["extensions"]["projectFoundation"]
    assert pf["melodySource"] == "model_generated"
    assert pf["phraseIntelligence"]["form"]["composition"] == "disabled"
    assert pf["phraseIntelligence"]["form"]["form"] == ["model_raw"]

    roles = {t["role"]: t["id"] for t in doc["tracks"]}
    assert "role.lead" in roles
    assert "role.drums" in roles

    lead_id = roles["role.lead"]
    lead_notes = []
    for clip in doc["clips"]:
        if clip["trackId"] != lead_id:
            continue
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        clip_start = int(clip.get("startTick") or 0)
        for n in content.get("notes") or []:
            lead_notes.append(
                (
                    int(n["pitch"]),
                    int(n["velocity"]),
                    clip_start + int(n["startTick"]),
                    int(n["durationTicks"]),
                )
            )
    # Sprint 3 + Phase 2: absolute melody includes decoded notes; motif echo may add copies
    assert len(lead_notes) >= 3
    expected = {(n.pitch, n.velocity, n.start_tick, n.duration_ticks) for n in seed}
    assert expected.issubset(set(lead_notes))


def test_assemble_melody_fallback_only():
    req = StructuredGenerationRequest(
        genre="pop",
        mood="happy",
        bars=8,
        key="C major",
        prompt="pop with melody",
    )
    plan = {
        "genre": "pop",
        "bars": 8,
        "structure": [{"section": "verse", "bars": 8}],
        "harmony": {"progression": ["C"], "rhythmPattern": "x"},
        "tracks": [
            {"type": "drums"},
            {"type": "bass"},
            {"type": "chords"},
            {"type": "melody"},
        ],
    }
    # Pitch tokens without densified onset/duration → decode fails → melody fallback
    bad_ids = [100 + 60, 228 + 80, 100 + 64, 228 + 70]
    doc = assemble_corpus_document(
        req,
        production_plan=plan,
        melody_type_ids=bad_ids,
    )
    pf = doc["extensions"]["projectFoundation"]
    assert pf["melodySource"] == "fallback_template"
    assert len(doc["tracks"]) >= 4
    # Project still has drums etc.
    assert any(t["role"] == "role.drums" for t in doc["tracks"])


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
