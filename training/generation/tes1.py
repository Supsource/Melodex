"""TES-1 — Tansen Event Schema v1.

Track-tagged compound-word stream. One timestep = 8 integer fields.
Does NOT use densified typeIds 356–499 (PFM v0 collision with the TS catalog).

Field layout
------------
0 event_type     8   PAD=0 EOS=1 NOTE=2 BAR=3 SECTION=4 TRACK=5 CHORD=6 REST=7
1 track_role     8   NONE=0 drums=1 bass=2 chords=3 melody=4 pads=5 other=6 reserved=7
2 pitch        128   MIDI 0–127
3 velocity     128   MIDI 0–127 (NOTE decode clamps min 1)
4 duration      16   0–15 → 1–16 sixteenths
5 position      16   sixteenth slot in bar
6 bar_index     64   explicit 0–63 (no wrap inference)
7 aux           32   SECTION: section_kind; CHORD: quality index; else 0

v1 assumes 4/4, PPQ 480. Tempo/key live on ProductionPlan + CorpusDocument timeline.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable

from generation.melody_decode import MelodyNote

TES_VERSION = "1.0.0"
TANSEN_VERSION = "1.0.0"

PPQ = 480
SIXTEENTH = PPQ // 4
BAR_TICKS = PPQ * 4
MAX_BARS = 64

NUM_FIELDS = 8

EVENT_PAD = 0
EVENT_EOS = 1
EVENT_NOTE = 2
EVENT_BAR = 3
EVENT_SECTION = 4
EVENT_TRACK = 5
EVENT_CHORD = 6
EVENT_REST = 7
EVENT_VOCAB_SIZE = 8

ROLE_NONE = 0
ROLE_DRUMS = 1
ROLE_BASS = 2
ROLE_CHORDS = 3
ROLE_MELODY = 4
ROLE_PADS = 5
ROLE_OTHER = 6
ROLE_RESERVED = 7
ROLE_VOCAB_SIZE = 8

PITCH_VOCAB_SIZE = 128
VELOCITY_VOCAB_SIZE = 128
DURATION_VOCAB_SIZE = 16
POSITION_VOCAB_SIZE = 16
BAR_VOCAB_SIZE = 64
AUX_VOCAB_SIZE = 32

FIELD_VOCAB_SIZES = [
    EVENT_VOCAB_SIZE,
    ROLE_VOCAB_SIZE,
    PITCH_VOCAB_SIZE,
    VELOCITY_VOCAB_SIZE,
    DURATION_VOCAB_SIZE,
    POSITION_VOCAB_SIZE,
    BAR_VOCAB_SIZE,
    AUX_VOCAB_SIZE,
]

SECTION_KINDS = (
    "intro",
    "verse",
    "chorus",
    "bridge",
    "outro",
    "build",
    "break",
    "unknown",
)
SECTION_KIND_TO_AUX = {name: i for i, name in enumerate(SECTION_KINDS)}
AUX_TO_SECTION_KIND = {i: name for name, i in SECTION_KIND_TO_AUX.items()}

ROLE_NAME_TO_ID = {
    "none": ROLE_NONE,
    "drums": ROLE_DRUMS,
    "bass": ROLE_BASS,
    "chords": ROLE_CHORDS,
    "harmony": ROLE_CHORDS,
    "melody": ROLE_MELODY,
    "lead": ROLE_MELODY,
    "pads": ROLE_PADS,
    "pad": ROLE_PADS,
    "other": ROLE_OTHER,
}
ROLE_ID_TO_NAME = {
    ROLE_DRUMS: "drums",
    ROLE_BASS: "bass",
    ROLE_CHORDS: "chords",
    ROLE_MELODY: "melody",
    ROLE_PADS: "pads",
    ROLE_OTHER: "other",
}

# After forced prefix, AR must not sample these event types (plan owns them).
BANNED_SAMPLED_EVENT_TYPES = frozenset({EVENT_SECTION, EVENT_TRACK, EVENT_CHORD})

PAD_STEP = [EVENT_PAD, 0, 0, 0, 0, 0, 0, 0]
EOS_STEP = [EVENT_EOS, 0, 0, 0, 0, 0, 0, 0]


def _clamp(value: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, int(value)))


def _duration_ticks_to_id(duration_ticks: int) -> int:
    sixteenths = max(1, min(16, int(duration_ticks) // SIXTEENTH or 1))
    return sixteenths - 1


def _id_to_duration_ticks(dur_id: int) -> int:
    return (_clamp(dur_id, 0, 15) + 1) * SIXTEENTH


def _start_tick_to_position_id(start_tick: int) -> int:
    return min(15, (int(start_tick) % BAR_TICKS) // SIXTEENTH)


def _start_tick_to_bar_index(start_tick: int) -> int:
    return _clamp(int(start_tick) // BAR_TICKS, 0, MAX_BARS - 1)


def empty_step(event_type: int, **fields: int) -> list[int]:
    step = list(PAD_STEP)
    step[0] = event_type
    if "track_role" in fields:
        step[1] = _clamp(fields["track_role"], 0, ROLE_VOCAB_SIZE - 1)
    if "pitch" in fields:
        step[2] = _clamp(fields["pitch"], 0, 127)
    if "velocity" in fields:
        step[3] = _clamp(fields["velocity"], 0, 127)
    if "duration" in fields:
        step[4] = _clamp(fields["duration"], 0, 15)
    if "position" in fields:
        step[5] = _clamp(fields["position"], 0, 15)
    if "bar_index" in fields:
        step[6] = _clamp(fields["bar_index"], 0, MAX_BARS - 1)
    if "aux" in fields:
        step[7] = _clamp(fields["aux"], 0, AUX_VOCAB_SIZE - 1)
    return step


def bar_step(bar_index: int) -> list[int]:
    return empty_step(EVENT_BAR, bar_index=bar_index)


def section_step(kind: str, bar_index: int) -> list[int]:
    aux = SECTION_KIND_TO_AUX.get(str(kind).lower(), SECTION_KIND_TO_AUX["unknown"])
    return empty_step(EVENT_SECTION, bar_index=bar_index, aux=aux)


def track_step(role: int | str) -> list[int]:
    if isinstance(role, str):
        role_id = ROLE_NAME_TO_ID.get(role.lower(), ROLE_OTHER)
    else:
        role_id = int(role)
    return empty_step(EVENT_TRACK, track_role=role_id)


def chord_step(*, bar_index: int, position: int, aux: int = 0) -> list[int]:
    return empty_step(
        EVENT_CHORD,
        track_role=ROLE_CHORDS,
        bar_index=bar_index,
        position=position,
        aux=aux,
    )


def note_step(
    note: MelodyNote,
    *,
    track_role: int,
) -> list[int]:
    return empty_step(
        EVENT_NOTE,
        track_role=track_role,
        pitch=_clamp(note.pitch, 0, 127),
        velocity=_clamp(note.velocity, 0, 127),
        duration=_duration_ticks_to_id(note.duration_ticks),
        position=_start_tick_to_position_id(note.start_tick),
        bar_index=_start_tick_to_bar_index(note.start_tick),
        aux=0,
    )


def rest_step(*, bar_index: int, position: int, duration: int = 0, track_role: int = ROLE_NONE) -> list[int]:
    return empty_step(
        EVENT_REST,
        track_role=track_role,
        bar_index=bar_index,
        position=position,
        duration=duration,
    )


@dataclass(frozen=True)
class Tes1Note:
    pitch: int
    velocity: int
    start_tick: int
    duration_ticks: int
    track_role: int

    def to_melody_note(self) -> MelodyNote:
        return MelodyNote(
            pitch=self.pitch,
            velocity=max(1, self.velocity),
            start_tick=self.start_tick,
            duration_ticks=self.duration_ticks,
        )


def encode_role_notes(
    notes: Iterable[MelodyNote],
    *,
    track_role: int,
) -> list[list[int]]:
    ordered = sorted(notes, key=lambda n: (n.start_tick, n.pitch))
    return [note_step(n, track_role=track_role) for n in ordered]


def encode_tes1_document(
    *,
    melody: list[MelodyNote] | None = None,
    bass: list[MelodyNote] | None = None,
    chords: list[MelodyNote] | None = None,
    structure: list[dict[str, Any]] | None = None,
    bars: int = 8,
    include_prefix: bool = True,
    include_eos: bool = False,
) -> list[list[int]]:
    """Build a TES-1 stream: optional plan prefix, then NOTES sorted by time/role/pitch."""
    steps: list[list[int]] = []
    bars_c = _clamp(bars, 1, MAX_BARS)

    if include_prefix:
        steps.append(bar_step(0))
        bar_cursor = 0
        if structure:
            for entry in structure:
                kind = str(entry.get("section") or entry.get("kind") or "unknown")
                length = max(1, int(entry.get("bars") or 4))
                steps.append(section_step(kind, bar_cursor))
                bar_cursor += length
        else:
            steps.append(section_step("verse", 0))
        for role in (ROLE_BASS, ROLE_CHORDS, ROLE_MELODY):
            steps.append(track_step(role))

    note_steps: list[list[int]] = []
    if bass:
        note_steps.extend(encode_role_notes(bass, track_role=ROLE_BASS))
    if chords:
        note_steps.extend(encode_role_notes(chords, track_role=ROLE_CHORDS))
    if melody:
        note_steps.extend(encode_role_notes(melody, track_role=ROLE_MELODY))
    note_steps.sort(key=lambda s: (s[6], s[1], s[5], s[2]))
    # Drop notes beyond v1 bar cap
    note_steps = [s for s in note_steps if s[6] < bars_c]
    steps.extend(note_steps)
    if include_eos:
        steps.append(list(EOS_STEP))
    return steps


def decode_tes1_notes(steps: list[list[int]]) -> list[Tes1Note]:
    notes: list[Tes1Note] = []
    for step in steps:
        if len(step) < NUM_FIELDS:
            continue
        if step[0] != EVENT_NOTE:
            continue
        bar_index = _clamp(step[6], 0, MAX_BARS - 1)
        position = _clamp(step[5], 0, 15)
        start_tick = bar_index * BAR_TICKS + position * SIXTEENTH
        notes.append(
            Tes1Note(
                pitch=_clamp(step[2], 0, 127),
                velocity=max(1, _clamp(step[3], 0, 127)),
                start_tick=start_tick,
                duration_ticks=_id_to_duration_ticks(step[4]),
                track_role=_clamp(step[1], 0, ROLE_VOCAB_SIZE - 1),
            )
        )
    notes.sort(key=lambda n: (n.start_tick, n.track_role, n.pitch))
    return notes


def notes_by_role(steps: list[list[int]]) -> dict[str, list[MelodyNote]]:
    grouped: dict[str, list[MelodyNote]] = {
        "melody": [],
        "bass": [],
        "chords": [],
        "pads": [],
        "drums": [],
        "other": [],
    }
    for n in decode_tes1_notes(steps):
        name = ROLE_ID_TO_NAME.get(n.track_role, "other")
        grouped.setdefault(name, []).append(n.to_melody_note())
    return grouped


def validate_tes1_steps(steps: list[list[int]]) -> tuple[bool, str | None]:
    for i, step in enumerate(steps):
        if len(step) != NUM_FIELDS:
            return False, f"step {i}: expected {NUM_FIELDS} fields, got {len(step)}"
        for j, (val, vocab) in enumerate(zip(step, FIELD_VOCAB_SIZES)):
            if not (0 <= int(val) < vocab):
                return False, f"step {i} field {j}: {val} out of range [0, {vocab})"
        if step[0] == EVENT_NOTE and step[6] >= MAX_BARS:
            return False, f"step {i}: bar_index out of v1 range"
    return True, None


def forced_prefix_from_plan(plan: dict[str, Any]) -> list[list[int]]:
    """Plan-owned prefix: BAR/SECTION/TRACK + CHORD grid. Not sampled."""
    bars = _clamp(int(plan.get("bars") or 8), 1, MAX_BARS)
    structure = plan.get("structure") if isinstance(plan.get("structure"), list) else None
    steps = encode_tes1_document(
        structure=structure,
        bars=bars,
        include_prefix=True,
        include_eos=False,
        melody=[],
        bass=[],
        chords=[],
    )
    harmony = plan.get("harmony") if isinstance(plan.get("harmony"), dict) else {}
    progression = list(harmony.get("progression") or [])
    if progression:
        cells = max(1, bars)
        for b in range(cells):
            aux = b % min(len(progression), AUX_VOCAB_SIZE)
            steps.append(chord_step(bar_index=b, position=0, aux=aux % AUX_VOCAB_SIZE))
    return steps


def constrain_sampled_event_type(event_type: int) -> int:
    """After prefix, map banned types to NOTE (plan owns SECTION/TRACK/CHORD)."""
    if event_type in BANNED_SAMPLED_EVENT_TYPES:
        return EVENT_NOTE
    if event_type == EVENT_PAD:
        return EVENT_NOTE
    return event_type


__all__ = [
    "AUX_VOCAB_SIZE",
    "BAR_TICKS",
    "BAR_VOCAB_SIZE",
    "BANNED_SAMPLED_EVENT_TYPES",
    "EOS_STEP",
    "EVENT_BAR",
    "EVENT_CHORD",
    "EVENT_EOS",
    "EVENT_NOTE",
    "EVENT_PAD",
    "EVENT_REST",
    "EVENT_SECTION",
    "EVENT_TRACK",
    "EVENT_VOCAB_SIZE",
    "FIELD_VOCAB_SIZES",
    "MAX_BARS",
    "NUM_FIELDS",
    "PAD_STEP",
    "PPQ",
    "ROLE_BASS",
    "ROLE_CHORDS",
    "ROLE_DRUMS",
    "ROLE_MELODY",
    "ROLE_PADS",
    "SIXTEENTH",
    "TANSEN_VERSION",
    "TES_VERSION",
    "Tes1Note",
    "bar_step",
    "chord_step",
    "constrain_sampled_event_type",
    "decode_tes1_notes",
    "encode_tes1_document",
    "forced_prefix_from_plan",
    "notes_by_role",
    "section_step",
    "track_step",
    "validate_tes1_steps",
]
