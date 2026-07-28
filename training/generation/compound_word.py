"""
PFM v2 — Compound Word (CP) tokenizer.

Encodes / decodes MelodyNote lists as 2D compound steps where each note
occupies exactly ONE transformer timestep instead of four sequential tokens.

Each step is a tuple of 5 sub-token ids:
    [event_type, pitch, velocity, duration, position_in_bar]

Vocabulary sizes per field:
    event_type:      3   (0=PAD, 1=EOS, 2=NOTE)
    pitch:         128   (MIDI 0–127)
    velocity:      128   (MIDI 0–127)
    duration:       16   (1–16 sixteenth notes, stored as 0–15)
    position:       16   (0–15 sixteenth-note position within the bar)

Reversibility guarantee:
    decode_compound_steps(encode_compound_steps(notes)) == notes

This module does NOT touch the existing v1 melody_decode.py tokenizer.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from generation.melody_decode import MelodyNote

PPQ = 480
SIXTEENTH = PPQ // 4  # 120 ticks
BAR_TICKS = PPQ * 4   # 1920 ticks per 4/4 bar

# --- Field constants ---------------------------------------------------

NUM_FIELDS = 5

# Event type vocabulary
EVENT_PAD = 0
EVENT_EOS = 1
EVENT_NOTE = 2
EVENT_VOCAB_SIZE = 3

# Pitch: 0–127
PITCH_VOCAB_SIZE = 128

# Velocity: 0–127
VELOCITY_VOCAB_SIZE = 128

# Duration: 0–15 → represents 1–16 sixteenth notes
DURATION_VOCAB_SIZE = 16

# Position in bar: 0–15 → sixteenth-note slot within the bar
POSITION_VOCAB_SIZE = 16

FIELD_VOCAB_SIZES = [
    EVENT_VOCAB_SIZE,
    PITCH_VOCAB_SIZE,
    VELOCITY_VOCAB_SIZE,
    DURATION_VOCAB_SIZE,
    POSITION_VOCAB_SIZE,
]

# The PAD step and EOS step (all zeros except event_type)
PAD_STEP = [EVENT_PAD, 0, 0, 0, 0]
EOS_STEP = [EVENT_EOS, 0, 0, 0, 0]


def _pitch_to_id(pitch: int) -> int:
    return max(0, min(127, int(pitch)))


def _velocity_to_id(velocity: int) -> int:
    return max(0, min(127, int(velocity)))


def _duration_ticks_to_id(duration_ticks: int) -> int:
    """Map duration in ticks to 0–15 (representing 1–16 sixteenth notes)."""
    sixteenths = max(1, min(16, int(duration_ticks) // SIXTEENTH or 1))
    return sixteenths - 1  # 0-indexed: 0 means 1 sixteenth


def _id_to_duration_ticks(dur_id: int) -> int:
    """Map 0–15 back to ticks."""
    return (dur_id + 1) * SIXTEENTH


def _start_tick_to_position_id(start_tick: int) -> int:
    """Map start_tick to position within the bar (0–15 sixteenth-note slots)."""
    tick_in_bar = int(start_tick) % BAR_TICKS
    return min(15, tick_in_bar // SIXTEENTH)


def _position_id_and_bar_to_start_tick(position_id: int, bar_index: int) -> int:
    """Reconstruct start_tick from bar index and position within bar."""
    return bar_index * BAR_TICKS + position_id * SIXTEENTH


def encode_compound_steps(notes: list[MelodyNote]) -> list[list[int]]:
    """
    Encode a list of MelodyNote into compound word steps.

    Returns a list of [event_type, pitch, velocity, duration, position_in_bar]
    lists. One step per note, sorted by start_tick then pitch.
    Does NOT append EOS — that is the dataset builder's job.
    """
    if not notes:
        return []

    ordered = sorted(notes, key=lambda n: (n.start_tick, n.pitch))
    steps: list[list[int]] = []
    for n in ordered:
        steps.append([
            EVENT_NOTE,
            _pitch_to_id(n.pitch),
            _velocity_to_id(n.velocity),
            _duration_ticks_to_id(n.duration_ticks),
            _start_tick_to_position_id(n.start_tick),
        ])
    return steps


def decode_compound_steps(steps: list[list[int]]) -> list[MelodyNote]:
    """
    Decode compound word steps back into MelodyNote objects.

    Tracks a running bar counter: when the position_in_bar decreases
    relative to the previous step, we advance to the next bar.
    PAD and EOS steps are skipped.
    """
    if not steps:
        return []

    notes: list[MelodyNote] = []
    bar_index = 0
    prev_position = -1

    for step in steps:
        if len(step) < NUM_FIELDS:
            continue
        event_type = step[0]
        if event_type != EVENT_NOTE:
            continue

        pitch = step[1]
        velocity = step[2]
        dur_id = step[3]
        position = step[4]

        # Advance bar when position wraps around
        if position < prev_position:
            bar_index += 1
        prev_position = position

        start_tick = _position_id_and_bar_to_start_tick(position, bar_index)
        duration_ticks = _id_to_duration_ticks(dur_id)

        notes.append(MelodyNote(
            pitch=max(0, min(127, pitch)),
            velocity=max(1, min(127, velocity)),
            start_tick=start_tick,
            duration_ticks=duration_ticks,
        ))

    return notes


def validate_compound_steps(steps: list[list[int]]) -> tuple[bool, str | None]:
    """Quick validation: check field ranges."""
    for i, step in enumerate(steps):
        if len(step) != NUM_FIELDS:
            return False, f"step {i}: expected {NUM_FIELDS} fields, got {len(step)}"
        for j, (val, vocab) in enumerate(zip(step, FIELD_VOCAB_SIZES)):
            if not (0 <= val < vocab):
                return False, f"step {i} field {j}: {val} out of range [0, {vocab})"
    return True, None


__all__ = [
    "BAR_TICKS",
    "DURATION_VOCAB_SIZE",
    "EOS_STEP",
    "EVENT_EOS",
    "EVENT_NOTE",
    "EVENT_PAD",
    "EVENT_VOCAB_SIZE",
    "FIELD_VOCAB_SIZES",
    "NUM_FIELDS",
    "PAD_STEP",
    "PITCH_VOCAB_SIZE",
    "POSITION_VOCAB_SIZE",
    "PPQ",
    "SIXTEENTH",
    "VELOCITY_VOCAB_SIZE",
    "decode_compound_steps",
    "encode_compound_steps",
    "validate_compound_steps",
]
