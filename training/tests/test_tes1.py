"""TES-1 encode/decode round-trip tests. Does not use densified typeIds."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.melody_decode import MelodyNote
from generation.tes1 import (
    BAR_TICKS,
    EVENT_BAR,
    EVENT_CHORD,
    EVENT_NOTE,
    EVENT_SECTION,
    EVENT_TRACK,
    FIELD_VOCAB_SIZES,
    NUM_FIELDS,
    ROLE_BASS,
    ROLE_CHORDS,
    ROLE_MELODY,
    SIXTEENTH,
    TES_VERSION,
    constrain_sampled_event_type,
    decode_tes1_notes,
    encode_tes1_document,
    forced_prefix_from_plan,
    notes_by_role,
    validate_tes1_steps,
)


def test_tes_version_pinned() -> None:
    assert TES_VERSION == "1.0.0"
    assert NUM_FIELDS == 8
    assert FIELD_VOCAB_SIZES == [8, 8, 128, 128, 16, 16, 64, 32]


def test_roundtrip_explicit_bar_index() -> None:
    """Unlike PFM v2, a lone note at bar 1 keeps bar_index."""
    notes = [MelodyNote(pitch=60, velocity=80, start_tick=BAR_TICKS, duration_ticks=120)]
    steps = encode_tes1_document(melody=notes, include_prefix=False)
    recovered = notes_by_role(steps)["melody"]
    assert len(recovered) == 1
    assert recovered[0].start_tick == BAR_TICKS
    assert recovered[0].pitch == 60
    assert recovered[0].duration_ticks == SIXTEENTH


def test_roundtrip_multi_role() -> None:
    melody = [
        MelodyNote(pitch=72, velocity=90, start_tick=0, duration_ticks=240),
        MelodyNote(pitch=74, velocity=80, start_tick=480, duration_ticks=240),
    ]
    bass = [MelodyNote(pitch=36, velocity=100, start_tick=0, duration_ticks=480)]
    chords = [
        MelodyNote(pitch=60, velocity=70, start_tick=0, duration_ticks=480),
        MelodyNote(pitch=64, velocity=70, start_tick=0, duration_ticks=480),
    ]
    steps = encode_tes1_document(melody=melody, bass=bass, chords=chords, include_prefix=False)
    ok, err = validate_tes1_steps(steps)
    assert ok, err
    by_role = notes_by_role(steps)
    assert [n.pitch for n in by_role["melody"]] == [72, 74]
    assert [n.pitch for n in by_role["bass"]] == [36]
    assert sorted(n.pitch for n in by_role["chords"]) == [60, 64]


def test_prefix_has_structure_tokens() -> None:
    steps = encode_tes1_document(
        structure=[{"section": "intro", "bars": 4}, {"section": "chorus", "bars": 4}],
        bars=8,
        include_prefix=True,
        melody=[],
    )
    types = [s[0] for s in steps]
    assert EVENT_BAR in types
    assert EVENT_SECTION in types
    assert EVENT_TRACK in types
    assert types.count(EVENT_SECTION) == 2


def test_forced_prefix_includes_chords_from_plan() -> None:
    plan = {
        "bars": 4,
        "structure": [{"section": "verse", "bars": 4}],
        "harmony": {"progression": ["Am", "F", "C", "G"]},
    }
    prefix = forced_prefix_from_plan(plan)
    assert any(s[0] == EVENT_CHORD for s in prefix)
    ok, err = validate_tes1_steps(prefix)
    assert ok, err


def test_does_not_use_densified_type_ids() -> None:
    notes = [MelodyNote(pitch=60, velocity=80, start_tick=0, duration_ticks=120)]
    steps = encode_tes1_document(melody=notes, include_prefix=False)
    flat = [v for step in steps for v in step]
    assert 356 not in flat
    assert 484 not in flat
    assert all(len(s) == 8 for s in steps)
    assert steps[0][0] == EVENT_NOTE
    assert steps[0][1] == ROLE_MELODY


def test_validate_rejects_bad_field() -> None:
    ok, err = validate_tes1_steps([[2, 4, 60, 80, 3, 0, 0, 99]])
    assert not ok
    assert err is not None
    assert "field 7" in err


def test_constrain_sampling_bans_plan_tokens() -> None:
    assert constrain_sampled_event_type(EVENT_SECTION) == EVENT_NOTE
    assert constrain_sampled_event_type(EVENT_TRACK) == EVENT_NOTE
    assert constrain_sampled_event_type(EVENT_CHORD) == EVENT_NOTE
    assert constrain_sampled_event_type(EVENT_NOTE) == EVENT_NOTE


def test_sort_order_time_then_role_then_pitch() -> None:
    melody = [MelodyNote(pitch=72, velocity=80, start_tick=0, duration_ticks=120)]
    bass = [MelodyNote(pitch=40, velocity=80, start_tick=0, duration_ticks=120)]
    steps = encode_tes1_document(melody=melody, bass=bass, include_prefix=False)
    assert steps[0][1] == ROLE_BASS
    assert steps[1][1] == ROLE_MELODY


def test_decode_skips_non_notes() -> None:
    steps = encode_tes1_document(
        melody=[MelodyNote(pitch=60, velocity=80, start_tick=0, duration_ticks=120)],
        include_prefix=True,
    )
    decoded = decode_tes1_notes(steps)
    assert len(decoded) == 1
    assert decoded[0].track_role == ROLE_MELODY


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
