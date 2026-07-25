"""
Milestone 17 Phase 1 — densified melody event codec.

Model typeIds → validated MIDI note events (onset, duration, pitch, velocity).
No handwritten melody templates on the success path.

Densified ranges (typeId only — no payloads required).
Chosen to fit research vocabs ≥ 512:

  Pitch:          100–227  (MIDI 0–127)
  Velocity:       228–355  (MIDI 0–127)
  Onset (16ths):  356–483  (0–127 sixteenth steps from bar 1)
  Duration:       484–499  (1–16 sixteenth notes)
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

PPQ = 480
SIXTEENTH = PPQ // 4  # 120

PITCH_LO, PITCH_HI = 100, 227
VEL_LO, VEL_HI = 228, 355
ONSET_LO, ONSET_HI = 356, 483  # 128 buckets
DUR_LO, DUR_HI = 484, 499  # 16 buckets → durations 1..16 sixteenths

MelodySource = Literal["model_generated", "fallback_template", "absent"]


@dataclass(frozen=True)
class MelodyNote:
    pitch: int
    velocity: int
    start_tick: int
    duration_ticks: int

    def to_corpus_note(self, note_id: str, channel: int = 0) -> dict[str, Any]:
        return {
            "id": note_id,
            "startTick": int(self.start_tick),
            "durationTicks": int(self.duration_ticks),
            "pitch": int(self.pitch),
            "velocity": int(self.velocity),
            "channel": channel,
        }


@dataclass
class MelodyDecodeResult:
    notes: list[MelodyNote]
    source: MelodySource
    valid: bool
    reason: str | None = None


def is_pitch_type_id(tid: int) -> bool:
    return PITCH_LO <= tid <= PITCH_HI


def is_velocity_type_id(tid: int) -> bool:
    return VEL_LO <= tid <= VEL_HI


def is_onset_type_id(tid: int) -> bool:
    return ONSET_LO <= tid <= ONSET_HI


def is_duration_type_id(tid: int) -> bool:
    return DUR_LO <= tid <= DUR_HI


def pitch_from_type_id(tid: int) -> int:
    return tid - PITCH_LO


def velocity_from_type_id(tid: int) -> int:
    return tid - VEL_LO


def onset_tick_from_type_id(tid: int) -> int:
    return (tid - ONSET_LO) * SIXTEENTH


def duration_ticks_from_type_id(tid: int) -> int:
    steps = (tid - DUR_LO) + 1  # 1..16
    return steps * SIXTEENTH


def type_id_from_pitch(pitch: int) -> int:
    return PITCH_LO + max(0, min(127, int(pitch)))


def type_id_from_velocity(velocity: int) -> int:
    return VEL_LO + max(0, min(127, int(velocity)))


def type_id_from_onset_tick(start_tick: int, *, max_sixteenths: int = 127) -> int:
    steps = max(0, min(max_sixteenths, int(start_tick) // SIXTEENTH))
    return ONSET_LO + steps


def type_id_from_duration_ticks(duration_ticks: int) -> int:
    steps = max(1, min(16, int(duration_ticks) // SIXTEENTH or 1))
    return DUR_LO + (steps - 1)


def encode_melody_event_type_ids(notes: list[MelodyNote]) -> list[int]:
    """Encode notes as PITCH, VELOCITY, ONSET, DURATION typeId quartets."""
    ids: list[int] = []
    for n in notes:
        ids.append(type_id_from_pitch(n.pitch))
        ids.append(type_id_from_velocity(n.velocity))
        ids.append(type_id_from_onset_tick(n.start_tick))
        ids.append(type_id_from_duration_ticks(n.duration_ticks))
    return ids


def decode_melody_events_from_type_ids(
    type_ids: list[int] | None,
    *,
    bars: int = 8,
    length_ticks: int | None = None,
) -> list[MelodyNote]:
    """
    Parse densified melody events from a typeId stream.

    Completes a note when pitch is found and companion velocity / onset / duration
    tokens are gathered from a short look-ahead window.
    Requires densified onset + duration tokens (no sequential timing invention).
    """
    if not type_ids:
        return []

    notes: list[MelodyNote] = []
    i = 0
    n = len(type_ids)

    while i < n:
        tid = int(type_ids[i])
        if not is_pitch_type_id(tid):
            i += 1
            continue

        pitch = pitch_from_type_id(tid)
        velocity: int | None = None
        onset: int | None = None
        duration: int | None = None

        j = i + 1
        while j < n and j < i + 8:
            t2 = int(type_ids[j])
            if is_velocity_type_id(t2) and velocity is None:
                velocity = velocity_from_type_id(t2)
            elif is_onset_type_id(t2) and onset is None:
                onset = onset_tick_from_type_id(t2)
            elif is_duration_type_id(t2) and duration is None:
                duration = duration_ticks_from_type_id(t2)
            elif is_pitch_type_id(t2):
                break
            j += 1

        # Require densified onset + duration for model_generated authenticity.
        if onset is None or duration is None:
            i += 1
            continue

        if velocity is None:
            velocity = 80

        notes.append(
            MelodyNote(
                pitch=pitch,
                velocity=velocity,
                start_tick=onset,
                duration_ticks=duration,
            )
        )
        i = j if j > i + 1 else i + 1

    return notes


def validate_melody_notes(
    notes: list[MelodyNote],
    *,
    bars: int = 8,
    length_ticks: int | None = None,
) -> MelodyDecodeResult:
    """Reject empty melodies and impossible pitch / duration / onset values."""
    max_ticks = length_ticks if length_ticks is not None else bars * PPQ * 4
    if not notes:
        return MelodyDecodeResult(
            notes=[],
            source="fallback_template",
            valid=False,
            reason="zero_notes",
        )

    cleaned: list[MelodyNote] = []
    for n in notes:
        if not (0 <= n.pitch <= 127):
            return MelodyDecodeResult(
                notes=[],
                source="fallback_template",
                valid=False,
                reason=f"impossible_pitch:{n.pitch}",
            )
        if n.duration_ticks <= 0 or n.duration_ticks > max_ticks:
            return MelodyDecodeResult(
                notes=[],
                source="fallback_template",
                valid=False,
                reason=f"impossible_duration:{n.duration_ticks}",
            )
        if n.start_tick < 0 or n.start_tick >= max_ticks:
            return MelodyDecodeResult(
                notes=[],
                source="fallback_template",
                valid=False,
                reason=f"impossible_onset:{n.start_tick}",
            )
        if not (1 <= n.velocity <= 127):
            return MelodyDecodeResult(
                notes=[],
                source="fallback_template",
                valid=False,
                reason=f"impossible_velocity:{n.velocity}",
            )
        dur = min(n.duration_ticks, max_ticks - n.start_tick)
        if dur <= 0:
            continue
        cleaned.append(
            MelodyNote(
                pitch=n.pitch,
                velocity=n.velocity,
                start_tick=n.start_tick,
                duration_ticks=dur,
            )
        )

    if not cleaned:
        return MelodyDecodeResult(
            notes=[],
            source="fallback_template",
            valid=False,
            reason="zero_notes_after_clamp",
        )

    return MelodyDecodeResult(
        notes=cleaned,
        source="model_generated",
        valid=True,
        reason=None,
    )


def resolve_model_melody(
    type_ids: list[int] | None,
    *,
    bars: int,
    length_ticks: int | None = None,
) -> MelodyDecodeResult:
    """Decode + validate model typeIds into melody notes."""
    raw = decode_melody_events_from_type_ids(
        type_ids,
        bars=bars,
        length_ticks=length_ticks,
    )
    return validate_melody_notes(raw, bars=bars, length_ticks=length_ticks)


__all__ = [
    "DUR_HI",
    "DUR_LO",
    "MelodyDecodeResult",
    "MelodyNote",
    "MelodySource",
    "ONSET_HI",
    "ONSET_LO",
    "PITCH_HI",
    "PITCH_LO",
    "PPQ",
    "SIXTEENTH",
    "VEL_HI",
    "VEL_LO",
    "decode_melody_events_from_type_ids",
    "encode_melody_event_type_ids",
    "resolve_model_melody",
    "validate_melody_notes",
]
