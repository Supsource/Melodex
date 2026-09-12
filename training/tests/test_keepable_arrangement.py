"""Tests for keepable arrangement recipes (Phase 1)."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.arrangement_recipes import (
    chord_notes_from_plan,
    pad_notes_sectioned,
    parse_chord_token,
    section_presence_mask,
)
from generation.assemble import _resolve_track_specs, assemble_corpus_document
from generation.melody_decode import MelodyNote, encode_melody_event_type_ids
from generation.structured_request import StructuredGenerationRequest
from models.project_foundation import ProjectFoundationModel
from omegaconf import OmegaConf
from models.project_foundation import build_project_foundation_model


def test_parse_named_and_roman_chords():
    root, tones = parse_chord_token("Am7", root_pc=0, minor=True)
    assert root == 9
    assert len(tones) >= 3
    root2, _ = parse_chord_token("I", root_pc=0, minor=False)
    assert root2 == 0


def test_section_mask_thins_intro_bass():
    regions = [
        {"id": "r0", "kind": "intro", "span": {"startTick": 0, "lengthTicks": 480 * 4 * 2}},
        {"id": "r1", "kind": "chorus", "span": {"startTick": 480 * 4 * 2, "lengthTicks": 480 * 4 * 6}},
    ]
    mask = section_presence_mask(regions, bars=8, track_type="bass", energy=0.5)
    assert mask[0] is False
    assert mask[2] is True


def test_chords_follow_plan_progression():
    plan = {
        "harmony": {"progression": ["C", "G", "Am", "F"], "rhythmPattern": "stab"},
    }
    notes = chord_notes_from_plan(4, 0, minor=False, energy=0.6, production_plan=plan)
    assert len(notes) > 4
    # stab puts notes on beats 0 and 2 → more than 3 notes per bar
    assert len(notes) >= 8


def test_assemble_ownership_and_masks():
    req = StructuredGenerationRequest(
        genre="lofi", mood="chill", bars=8, key="A minor", energy=0.4, prompt="x"
    )
    plan = {
        "genre": "lofi",
        "bars": 8,
        "structure": [
            {"section": "intro", "bars": 2},
            {"section": "verse", "bars": 3},
            {"section": "chorus", "bars": 3},
        ],
        "harmony": {"progression": ["Am7", "Dm7", "G7", "Cmaj7"], "rhythmPattern": "laid-back"},
        "tracks": [
            {"type": "drums"},
            {"type": "bass"},
            {"type": "chords"},
            {"type": "pads"},
            {"type": "melody"},
        ],
    }
    seed = [
        MelodyNote(69, 80, 0, 240),
        MelodyNote(72, 82, 480, 240),
        MelodyNote(76, 78, 960, 480),
        MelodyNote(74, 75, 1920, 240),
        MelodyNote(72, 70, 2400, 240),
        MelodyNote(69, 68, 2880, 480),
    ]
    doc = assemble_corpus_document(
        req,
        production_plan=plan,
        melody_type_ids=encode_melody_event_type_ids(seed),
    )
    pf = doc["extensions"]["projectFoundation"]
    assert pf["melodySource"] == "model_generated"
    assert pf["ownership"]["leadPct"] == 100.0
    assert pf["ownership"]["overallPct"] > 0
    assert len(doc["harmony"]["spans"]) == 8  # per-bar progression
    assert isinstance(doc["automation"], list)


def test_sample_pitches_returns_list():
    cfg = OmegaConf.create(
        {
            "model": {
                "d_model": 32,
                "n_heads": 4,
                "n_layers": 1,
                "dim_feedforward": 64,
                "dropout": 0.0,
                "max_seq_len": 64,
                "control_dim": 32,
            }
        }
    )
    model = build_project_foundation_model(cfg, vocab_size=512, pad_id=0)
    model.eval()
    import torch

    ctrl = torch.zeros(1, 32)
    pitches = model.sample_pitches(control=ctrl, n=4, temperature=1.0)
    assert isinstance(pitches, list)
    assert len(pitches) == 4
    assert all(0 <= p <= 127 for p in pitches)


def test_pad_notes_are_phrased_per_region():
    regions = [
        {"id": "r0", "kind": "intro", "span": {"startTick": 0, "lengthTicks": 480 * 4 * 2}},
        {"id": "r1", "kind": "verse", "span": {"startTick": 480 * 4 * 2, "lengthTicks": 480 * 4 * 3}},
        {"id": "r2", "kind": "chorus", "span": {"startTick": 480 * 4 * 5, "lengthTicks": 480 * 4 * 3}},
    ]
    mask = [True] * 8
    notes = pad_notes_sectioned(
        8,
        0,
        [0, 2, 4, 5, 7, 9, 11],
        0.4,
        mask,
        regions=regions,
    )
    assert notes
    starts = {int(n["startTick"]) for n in notes}
    assert len(starts) >= 3
    song_ticks = 8 * 480 * 4
    assert max(int(n["durationTicks"]) for n in notes) < song_ticks


def test_resolve_track_specs_keeps_one_texture_family():
    req = StructuredGenerationRequest(genre="lofi", mood="chill", bars=8, key="A minor", energy=0.4)
    specs = _resolve_track_specs(
        req,
        {
            "tracks": [
                {"type": "drums"},
                {"type": "bass"},
                {"type": "chords"},
                {"type": "pads"},
                {"type": "synth"},
                {"type": "ambient"},
            ]
        },
    )
    texture = [spec for spec in specs if spec[0] in ("pads", "synth", "ambient", "ambient_pad")]
    assert len(texture) == 1
