"""PFM v2 — Compound Word tokenizer tests."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.compound_word import (
    BAR_TICKS,
    DURATION_VOCAB_SIZE,
    EOS_STEP,
    EVENT_EOS,
    EVENT_NOTE,
    EVENT_PAD,
    FIELD_VOCAB_SIZES,
    NUM_FIELDS,
    PAD_STEP,
    SIXTEENTH,
    decode_compound_steps,
    encode_compound_steps,
    validate_compound_steps,
)
from generation.melody_decode import MelodyNote


# --- Reversibility tests ---


def test_roundtrip_single_note():
    """Encode → decode a single note produces the same note."""
    notes = [MelodyNote(pitch=60, velocity=80, start_tick=0, duration_ticks=240)]
    steps = encode_compound_steps(notes)
    assert len(steps) == 1
    assert steps[0][0] == EVENT_NOTE
    recovered = decode_compound_steps(steps)
    assert len(recovered) == 1
    assert recovered[0].pitch == 60
    assert recovered[0].velocity == 80
    assert recovered[0].start_tick == 0
    assert recovered[0].duration_ticks == 240


def test_roundtrip_multiple_notes_same_bar():
    """Notes within the same bar round-trip correctly."""
    notes = [
        MelodyNote(pitch=60, velocity=90, start_tick=0, duration_ticks=120),
        MelodyNote(pitch=64, velocity=80, start_tick=480, duration_ticks=480),
        MelodyNote(pitch=67, velocity=70, start_tick=960, duration_ticks=240),
    ]
    steps = encode_compound_steps(notes)
    assert len(steps) == 3
    recovered = decode_compound_steps(steps)
    assert len(recovered) == 3
    for orig, rec in zip(notes, recovered):
        assert orig.pitch == rec.pitch
        assert orig.velocity == rec.velocity
        assert orig.start_tick == rec.start_tick
        assert orig.duration_ticks == rec.duration_ticks


def test_roundtrip_multi_bar():
    """Notes spanning multiple bars round-trip correctly."""
    notes = [
        MelodyNote(pitch=60, velocity=80, start_tick=0, duration_ticks=120),      # bar 0, pos 0
        MelodyNote(pitch=64, velocity=80, start_tick=480, duration_ticks=120),     # bar 0, pos 4
        MelodyNote(pitch=67, velocity=80, start_tick=1920, duration_ticks=240),    # bar 1, pos 0
        MelodyNote(pitch=72, velocity=80, start_tick=2400, duration_ticks=120),    # bar 1, pos 4
        MelodyNote(pitch=60, velocity=80, start_tick=3840, duration_ticks=120),    # bar 2, pos 0
    ]
    steps = encode_compound_steps(notes)
    assert len(steps) == 5
    recovered = decode_compound_steps(steps)
    assert len(recovered) == 5
    for orig, rec in zip(notes, recovered):
        assert orig.pitch == rec.pitch
        assert orig.velocity == rec.velocity
        assert orig.start_tick == rec.start_tick
        assert orig.duration_ticks == rec.duration_ticks


def test_roundtrip_empty():
    """Empty input produces empty output."""
    assert encode_compound_steps([]) == []
    assert decode_compound_steps([]) == []


def test_roundtrip_note_at_bar_boundary():
    """
    A single note at bar 1 position 0 cannot round-trip the bar index
    because CP encodes only position_in_bar (not absolute bar).
    The bar is inferred from sequence ordering: position wrap = new bar.
    With one note, there's no wrap → decoder assigns bar 0.
    Multi-note sequences across bars round-trip correctly (see test_roundtrip_multi_bar).
    """
    notes = [MelodyNote(pitch=60, velocity=80, start_tick=1920, duration_ticks=120)]
    steps = encode_compound_steps(notes)
    recovered = decode_compound_steps(steps)
    assert len(recovered) == 1
    # Position within bar is correct (position 0)
    assert recovered[0].start_tick == 0  # bar 0 position 0 (bar index lost)
    assert recovered[0].pitch == 60
    assert recovered[0].duration_ticks == 120


# --- Encoding specifics ---


def test_encode_step_shape():
    """Each step is exactly NUM_FIELDS wide."""
    notes = [MelodyNote(pitch=72, velocity=100, start_tick=0, duration_ticks=480)]
    steps = encode_compound_steps(notes)
    assert len(steps[0]) == NUM_FIELDS


def test_encode_sorts_by_start_tick():
    """Encoder sorts notes by (start_tick, pitch)."""
    notes = [
        MelodyNote(pitch=72, velocity=80, start_tick=960, duration_ticks=120),
        MelodyNote(pitch=60, velocity=80, start_tick=0, duration_ticks=120),
    ]
    steps = encode_compound_steps(notes)
    assert steps[0][1] == 60  # pitch of first note
    assert steps[1][1] == 72  # pitch of second note


def test_duration_clamp():
    """Durations outside 1–16 sixteenths are clamped."""
    # Very short duration → 1 sixteenth
    notes = [MelodyNote(pitch=60, velocity=80, start_tick=0, duration_ticks=10)]
    steps = encode_compound_steps(notes)
    recovered = decode_compound_steps(steps)
    assert recovered[0].duration_ticks == SIXTEENTH  # 1 sixteenth = 120 ticks

    # Very long duration → 16 sixteenths
    notes2 = [MelodyNote(pitch=60, velocity=80, start_tick=0, duration_ticks=99999)]
    steps2 = encode_compound_steps(notes2)
    recovered2 = decode_compound_steps(steps2)
    assert recovered2[0].duration_ticks == 16 * SIXTEENTH


def test_pitch_clamp():
    """Pitches outside 0–127 are clamped."""
    notes = [MelodyNote(pitch=200, velocity=80, start_tick=0, duration_ticks=120)]
    steps = encode_compound_steps(notes)
    assert steps[0][1] == 127


# --- Decode robustness ---


def test_decode_skips_pad_and_eos():
    """PAD and EOS steps are ignored during decode."""
    steps = [PAD_STEP, [EVENT_NOTE, 60, 80, 0, 0], EOS_STEP, PAD_STEP]
    notes = decode_compound_steps(steps)
    assert len(notes) == 1
    assert notes[0].pitch == 60


def test_decode_skips_short_steps():
    """Steps with fewer than NUM_FIELDS fields are skipped."""
    steps = [[EVENT_NOTE, 60, 80], [EVENT_NOTE, 64, 80, 2, 4]]  # first is too short
    notes = decode_compound_steps(steps)
    assert len(notes) == 1
    assert notes[0].pitch == 64


# --- Validation ---


def test_validate_good_steps():
    """Valid steps pass validation."""
    steps = [[EVENT_NOTE, 60, 80, 3, 0], [EVENT_NOTE, 72, 100, 7, 8]]
    ok, err = validate_compound_steps(steps)
    assert ok
    assert err is None


def test_validate_bad_event_type():
    """Event type out of range fails."""
    steps = [[99, 60, 80, 3, 0]]
    ok, err = validate_compound_steps(steps)
    assert not ok
    assert "field 0" in err


def test_validate_bad_pitch():
    """Pitch out of range fails."""
    steps = [[EVENT_NOTE, 200, 80, 3, 0]]
    ok, err = validate_compound_steps(steps)
    assert not ok
    assert "field 1" in err


def test_validate_bad_duration():
    """Duration out of range fails."""
    steps = [[EVENT_NOTE, 60, 80, 20, 0]]
    ok, err = validate_compound_steps(steps)
    assert not ok
    assert "field 3" in err


# --- Compression ratio check ---


def test_compression_ratio():
    """Verify that CP uses 4x fewer timesteps than the v1 flat encoding."""
    from generation.melody_decode import encode_melody_event_type_ids

    notes = [
        MelodyNote(pitch=60, velocity=80, start_tick=i * 480, duration_ticks=240)
        for i in range(16)
    ]
    v1_ids = encode_melody_event_type_ids(notes)
    v2_steps = encode_compound_steps(notes)
    assert len(v1_ids) == 64  # 16 notes × 4 tokens
    assert len(v2_steps) == 16  # 16 notes × 1 step
    assert len(v1_ids) / len(v2_steps) == 4.0


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
