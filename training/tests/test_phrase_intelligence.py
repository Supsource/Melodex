"""Milestone 18 — phrase intelligence unit tests."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.assemble import assemble_corpus_document, encode_arrangement_type_ids
from generation.melody_decode import (
    MelodyNote,
    encode_melody_event_type_ids,
    resolve_model_melody,
)
from generation.phrase_intelligence import (
    PHRASE_END_ID,
    PHRASE_START_ID,
    build_phrase_vocabulary,
    compose_phrased_melody,
    evaluate_melody_phrases,
    extract_phrases_from_notes,
)
from generation.structured_request import StructuredGenerationRequest


def _wandering_notes() -> list[MelodyNote]:
    # Continuous stream without clear gaps — model-like wandering
    notes = []
    t = 0
    for i, pitch in enumerate([60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79]):
        notes.append(MelodyNote(pitch, 80 + (i % 5), t, 180))
        t += 200
    return notes


def test_extract_phrases_by_gap():
    notes = [
        MelodyNote(60, 80, 0, 240),
        MelodyNote(62, 80, 240, 240),
        MelodyNote(64, 80, 480, 240),
        # gap
        MelodyNote(67, 80, 1440, 240),
        MelodyNote(65, 80, 1680, 240),
        MelodyNote(64, 80, 1920, 240),
    ]
    phrases = extract_phrases_from_notes(notes, gap_ticks=480, min_notes=2)
    assert len(phrases) == 2


def test_compose_creates_repeating_motifs():
    raw = _wandering_notes()
    phrased, phrases, meta = compose_phrased_melody(raw, bars=8, phrase_length_bars=2)
    assert phrased
    assert len(phrased) <= len(raw)  # not optimising for more notes
    metrics = evaluate_melody_phrases(phrased, bars=8, phrases=phrases)
    assert metrics.phrase_count >= 2
    assert metrics.repeated_motifs >= 1
    assert "question" in meta["form"]


def test_vocabulary_finds_recurring_motifs():
    motif = [
        MelodyNote(60, 80, 0, 240),
        MelodyNote(64, 80, 240, 240),
        MelodyNote(67, 80, 480, 240),
    ]
    phrases_a = extract_phrases_from_notes(motif + [
        MelodyNote(60, 80, 1920, 240),
        MelodyNote(64, 80, 2160, 240),
        MelodyNote(67, 80, 2400, 240),
    ], min_notes=3)
    phrases_b = extract_phrases_from_notes([
        MelodyNote(72, 80, 0, 240),  # transpose-invariant contour  +4,+3
        MelodyNote(76, 80, 240, 240),
        MelodyNote(79, 80, 480, 240),
    ], min_notes=3)
    vocab = build_phrase_vocabulary([phrases_a, phrases_b], min_count=2)
    assert len(vocab.entries) >= 1


def test_assemble_emits_phrase_metrics():
    req = StructuredGenerationRequest(
        genre="synthwave", mood="energetic", bars=8, key="A minor", prompt="lead"
    )
    plan = {
        "genre": "synthwave",
        "bars": 8,
        "expressive": {"phraseLengthBars": 2},
        "structure": [{"section": "verse", "bars": 8}],
        "harmony": {"progression": ["Am"], "rhythmPattern": "x"},
        "tracks": [
            {"type": "drums"},
            {"type": "bass"},
            {"type": "chords"},
            {"type": "pads"},
            {"type": "melody"},
        ],
    }
    seed = _wandering_notes()[:8]
    melody_ids = encode_melody_event_type_ids(seed)
    decoded = resolve_model_melody(melody_ids, bars=8)
    assert decoded.valid
    doc = assemble_corpus_document(req, production_plan=plan, melody_type_ids=melody_ids)
    pf = doc["extensions"]["projectFoundation"]
    pi = pf["phraseIntelligence"]
    # Sprint 3: metrics are observational; form is not rewritten
    assert pi["form"]["composition"] == "disabled"
    assert pi["form"]["form"] == ["model_raw"]
    assert pi["metrics"]["phrase_count"] >= 1

    lead_id = next(t["id"] for t in doc["tracks"] if t["role"] == "role.lead")
    abs_notes = []
    for clip in doc["clips"]:
        if clip["trackId"] != lead_id:
            continue
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        base = int(clip.get("startTick") or 0)
        for n in content.get("notes") or []:
            abs_notes.append(
                (
                    int(n["pitch"]),
                    int(n["velocity"]),
                    base + int(n["startTick"]),
                    int(n["durationTicks"]),
                )
            )
    expected = {
        (n.pitch, n.velocity, n.start_tick, n.duration_ticks) for n in decoded.notes
    }
    # Motif echo may append copies later; original decoded events must remain
    assert expected.issubset(set(abs_notes))


def test_training_stream_has_phrase_boundaries():
    notes = [
        MelodyNote(60, 80, 0, 240),
        MelodyNote(62, 80, 240, 240),
        MelodyNote(64, 80, 480, 240),
        MelodyNote(67, 80, 1440, 240),
        MelodyNote(65, 80, 1680, 240),
        MelodyNote(64, 80, 1920, 480),
    ]
    doc = {
        "timeline": {"regions": [], "ppq": 480},
        "tracks": [{"id": "trk.0"}],
        "clips": [
            {
                "trackId": "trk.0",
                "startTick": 0,
                "lengthTicks": 3840,
                "content": {
                    "kind": "midi",
                    "notes": [n.to_corpus_note(f"n{i}") for i, n in enumerate(notes)],
                },
            }
        ],
    }
    ids = encode_arrangement_type_ids(doc)
    assert PHRASE_START_ID in ids
    assert PHRASE_END_ID in ids
