"""Diverse first-party TES-1 synthetic songs.

TES-1 / Tansen v1 remain 4/4 (16 slots/bar). Meter is not varied.
All examples are Melodex-owned `first_party.synthetic` — not POP909/Slakh/MAESTRO.

The previous generator (index % 12 root, hard-coded A minor + Am–F–C–G,
walking diatonic melody, root/fifth bass, 8-bar verse/chorus) is replaced
by a seeded combinatorial writer. Trivial transposition of one template
is avoided by coupling genre to rhythm/density and sampling independent
harmony, contour, bass pattern, and form.

d3 writer (this file only; TES-1 schema unchanged):
- explicit melody/bass REST events at phrase and intra-phrase breaths
- interval-driven melody with post-leap compensation (few ≥P5 leaps)
- contour that moves a running MIDI pitch instead of wrapping scale degrees
- thinner chord voicings (2–3 notes, fewer attacks)
"""

from __future__ import annotations

import random
from typing import Any

from generation.melody_decode import MelodyNote
from generation.tes1 import (
    EVENT_EOS,
    EVENT_NOTE,
    ROLE_BASS,
    ROLE_MELODY,
    rest_step,
)

PPQ = 480
SIXTEENTH = 120
BAR = 1920

# Scale degrees 0–6 within the mode.
MAJOR_PCS = [0, 2, 4, 5, 7, 9, 11]
MINOR_PCS = [0, 2, 3, 5, 7, 8, 10]
MAJOR_QUAL = ["maj", "min", "min", "maj", "maj", "min", "dim"]
MINOR_QUAL = ["min", "dim", "maj", "min", "min", "maj", "maj"]

PC_NAME = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

KEYS: list[tuple[str, int, bool]] = [
    ("C major", 0, False),
    ("G major", 7, False),
    ("D major", 2, False),
    ("A major", 9, False),
    ("F major", 5, False),
    ("Bb major", 10, False),
    ("Eb major", 3, False),
    ("A minor", 9, True),
    ("E minor", 4, True),
    ("D minor", 2, True),
    ("G minor", 7, True),
    ("C minor", 0, True),
    ("F minor", 5, True),
    ("B minor", 11, True),
]

# Diatonic degree sequences (not raw MIDI). Includes vi–IV–I–V among many others.
DEGREE_PROGRESSIONS: list[list[int]] = [
    [0, 3, 4, 0],  # I IV V I
    [0, 4, 5, 3],  # I V vi IV
    [0, 5, 3, 4],  # I vi IV V
    [5, 3, 0, 4],  # vi IV I V  (Am–F–C–G only in C major)
    [0, 4, 0, 5],
    [1, 4, 0],  # ii V I
    [1, 4, 0, 0],
    [0, 3, 0, 4],
    [0, 0, 3, 4],
    [5, 4, 3, 4],
    [0, 5, 1, 4],
    [2, 5, 0, 4],
    [0, 3, 4, 3, 0],
    [0, 4, 5, 4, 3, 0],
    [0, 0, 0, 0, 3, 3, 0, 0, 4, 3, 0, 4],  # 12-bar blues degrees
    [5, 3, 4, 0],
    [0, 1, 4, 0],
    [3, 4, 0],
    [0, 6, 5, 4],  # I vii vi V (modal color; vii treated diatonically)
    [5, 1, 4, 0],
]

GENRES = ("lofi", "house", "jazz", "rock", "pop", "cinematic", "electronic", "ambient")
MOODS = ("chill", "energetic", "dark", "happy", "emotional", "focused", "groovy")

STRUCTURES: list[list[tuple[str, int]]] = [
    [("verse", 4)],
    [("verse", 8)],
    [("intro", 2), ("verse", 6)],
    [("verse", 4), ("chorus", 4)],
    [("verse", 4), ("chorus", 8)],
    [("intro", 4), ("verse", 4), ("chorus", 4)],
    [("verse", 8), ("chorus", 8)],
    [("verse", 4), ("chorus", 4), ("verse", 4)],
    [("intro", 2), ("verse", 4), ("chorus", 4), ("outro", 2)],
    [("chorus", 4), ("verse", 8)],
    [("build", 4), ("chorus", 4)],
]


def _pc_name(pc: int) -> str:
    return PC_NAME[pc % 12]


def _chord_symbol(tonic: int, minor: bool, degree: int) -> str:
    scale = MINOR_PCS if minor else MAJOR_PCS
    qual = MINOR_QUAL if minor else MAJOR_QUAL
    d = degree % 7
    root = (tonic + scale[d]) % 12
    q = qual[d]
    name = _pc_name(root)
    if q == "min":
        return f"{name}m"
    if q == "dim":
        return f"{name}dim"
    return name


def _triad_pcs(tonic: int, minor: bool, degree: int) -> list[int]:
    scale = MINOR_PCS if minor else MAJOR_PCS
    d = degree % 7
    root = (tonic + scale[d]) % 12
    third_off = 3 if (MINOR_QUAL if minor else MAJOR_QUAL)[d] in {"min", "dim"} else 4
    fifth_off = 6 if (MINOR_QUAL if minor else MAJOR_QUAL)[d] == "dim" else 7
    return [root, (root + third_off) % 12, (root + fifth_off) % 12]


def make_diverse_synthetic_example(index: int) -> dict[str, Any]:
    rng = random.Random(index * 1_000_003 + 17)
    key_name, tonic, is_minor = KEYS[index % len(KEYS)]
    # Extra tonic jitter so index%len(KEYS) is not the only axis
    if rng.random() < 0.35:
        key_name, tonic, is_minor = rng.choice(KEYS)
    scale = MINOR_PCS if is_minor else MAJOR_PCS
    genre = GENRES[index % len(GENRES)]
    if rng.random() < 0.4:
        genre = rng.choice(GENRES)
    mood = rng.choice(MOODS)

    # Genre actually changes density / rhythm / bass, not only labels.
    if genre in {"lofi", "ambient"}:
        tempo = rng.choice([68, 72, 76, 80, 84, 88])
        energy = rng.uniform(0.25, 0.5)
        density = rng.uniform(0.25, 0.5)
        mel_slots = rng.choice([2, 3, 4])  # notes per bar target
        bass_style = rng.choice(["roots", "roots_rests", "fifth_sparse"])
        harm_rhythm = rng.choice(["hold", "half"])
    elif genre in {"house", "electronic"}:
        tempo = rng.choice([118, 122, 124, 128, 132])
        energy = rng.uniform(0.55, 0.9)
        density = rng.uniform(0.55, 0.85)
        mel_slots = rng.choice([4, 6, 8])
        bass_style = rng.choice(["ostinato", "offbeat", "roots"])
        harm_rhythm = rng.choice(["bar", "half"])
    elif genre == "jazz":
        tempo = rng.choice([88, 96, 108, 116, 140])
        energy = rng.uniform(0.4, 0.75)
        density = rng.uniform(0.45, 0.7)
        mel_slots = rng.choice([5, 6, 8])
        bass_style = rng.choice(["walk", "two_feel", "roots"])
        harm_rhythm = rng.choice(["half", "slot"])
    elif genre == "rock":
        tempo = rng.choice([100, 110, 120, 132, 144])
        energy = rng.uniform(0.6, 0.95)
        density = rng.uniform(0.5, 0.8)
        mel_slots = rng.choice([3, 4, 6])
        bass_style = rng.choice(["root_fifth", "pump", "roots"])
        harm_rhythm = rng.choice(["bar", "half"])
    elif genre == "cinematic":
        tempo = rng.choice([60, 72, 80, 96])
        energy = rng.uniform(0.35, 0.7)
        density = rng.uniform(0.2, 0.45)
        mel_slots = rng.choice([1, 2, 3])
        bass_style = rng.choice(["pedal", "roots", "fifth_sparse"])
        harm_rhythm = rng.choice(["hold", "bar"])
    else:  # pop
        tempo = rng.choice([92, 100, 108, 116, 120])
        energy = rng.uniform(0.45, 0.8)
        density = rng.uniform(0.4, 0.7)
        mel_slots = rng.choice([3, 4, 5])
        bass_style = rng.choice(["roots", "root_fifth", "offbeat"])
        harm_rhythm = rng.choice(["bar", "half"])

    form = rng.choice(STRUCTURES)
    bars = sum(b for _, b in form)
    bars = max(4, min(32, bars))
    # Truncate form to `bars`
    trimmed: list[tuple[str, int]] = []
    acc = 0
    for name, n in form:
        if acc >= bars:
            break
        take = min(n, bars - acc)
        trimmed.append((name, take))
        acc += take
    if acc < bars:
        trimmed.append(("verse", bars - acc))

    prog_deg = list(rng.choice(DEGREE_PROGRESSIONS))
    symbols = [_chord_symbol(tonic, is_minor, d) for d in prog_deg]

    melody, melody_rests = _build_melody(
        rng,
        tonic=tonic,
        scale=scale,
        bars=bars,
        slots=mel_slots,
        genre=genre,
        is_minor=is_minor,
        degrees=prog_deg,
    )
    bass, bass_rests = _build_bass(
        rng,
        tonic=tonic,
        scale=scale,
        bars=bars,
        style=bass_style,
        degrees=prog_deg,
        is_minor=is_minor,
    )
    chords = _build_chords(
        rng,
        tonic=tonic,
        is_minor=is_minor,
        bars=bars,
        degrees=prog_deg,
        harm_rhythm=harm_rhythm,
        genre=genre,
    )

    structure = [{"section": n, "bars": b} for n, b in trimmed]
    plan = {
        "schemaVersion": "1.0.0",
        "genre": genre,
        "mood": mood,
        "tempoBpm": int(tempo),
        "key": key_name,
        "bars": bars,
        "energy": round(energy, 3),
        "noteDensity": round(density, 3),
        "structure": structure,
        "harmony": {
            "progression": symbols,
            "rhythmPattern": harm_rhythm,
        },
        "tracks": [{"type": "bass"}, {"type": "chords"}, {"type": "melody"}],
        "meter": "4/4",
        "expressive": {
            "phraseLengthBars": 2 if bars >= 8 else 1,
            "repetitionVsVariation": round(rng.uniform(0.2, 0.8), 3),
            "chordToneBias": round(rng.uniform(0.4, 0.9), 3),
        },
    }
    return {
        "plan": plan,
        "melody": melody,
        "bass": bass,
        "chords": chords,
        "rests": melody_rests + bass_rests,
    }


def _degree_at_bar(degrees: list[int], bar: int) -> int:
    return degrees[bar % len(degrees)]


# Semitone magnitudes; 2nds dominate, ≥P5 is rare (d2 gens were ~40% leaps ≥7).
_INTERVAL_MAGS = [0, 1, 2, 3, 4, 5, 7, 12]
_INTERVAL_W = [10, 14, 34, 18, 12, 7, 4, 1]


def _scale_pcs(tonic: int, scale: list[int]) -> list[int]:
    return [(tonic + d) % 12 for d in scale]


def _snap_pitch(target: int, allowed_pcs: list[int], lo: int, hi: int) -> int:
    target = max(lo, min(hi, int(target)))
    best = target
    best_d = 99
    for delta in range(0, 13):
        for sign in (0, 1, -1) if delta else (0,):
            cand = target + sign * delta
            if cand < lo or cand > hi:
                continue
            if (cand % 12) not in allowed_pcs:
                continue
            d = abs(cand - target)
            if d < best_d:
                best_d, best = d, cand
        if best_d == 0:
            break
    if best_d == 99:
        for octv in range(lo // 12, hi // 12 + 2):
            for pc in allowed_pcs:
                cand = octv * 12 + pc
                if lo <= cand <= hi and abs(cand - target) < best_d:
                    best_d, best = abs(cand - target), cand
    return best


def _contour_sign(contour: str, bar: int, bars: int, note_i: int) -> int:
    t = bar / max(1, bars - 1)
    if contour == "arch":
        return 1 if t < 0.5 else -1
    if contour == "descend":
        return -1
    if contour == "ascend":
        return 1
    if contour == "valley":
        return -1 if t < 0.5 else 1
    if contour == "wave":
        return 1 if (bar // 2) % 2 == 0 else -1
    if contour == "pendulum":
        return 1 if note_i % 2 == 0 else -1
    return 0  # motif / mixed: random later


def _sample_interval(rng: random.Random, *, sign_hint: int, force_step: bool) -> int:
    if force_step:
        mag = rng.choice([1, 1, 2, 2, 2, 3])
    else:
        mag = rng.choices(_INTERVAL_MAGS, weights=_INTERVAL_W, k=1)[0]
    if mag == 0:
        return 0
    if sign_hint == 0:
        sign = rng.choice([-1, 1])
    else:
        sign = sign_hint
        if rng.random() < 0.12:
            sign = -sign
    return sign * mag


def attach_rests_to_tes1_steps(
    steps: list[list[int]],
    rests: list[dict[str, int]],
    bars: int,
) -> list[list[int]]:
    """Insert TES-1 REST events (schema unchanged) after NOTE encode."""
    prefix: list[list[int]] = []
    body: list[list[int]] = []
    eos: list[int] | None = None
    seen_note = False
    for s in steps:
        if s[0] == EVENT_EOS:
            eos = list(s)
            continue
        if s[0] == EVENT_NOTE:
            seen_note = True
            body.append(s)
        elif seen_note:
            body.append(s)
        else:
            prefix.append(s)
    occupied = {(int(s[6]), int(s[1]), int(s[5])) for s in body}
    for r in rests:
        bar = int(r["bar"])
        if bar < 0 or bar >= bars:
            continue
        pos = int(r["position"]) % 16
        role = int(r.get("track_role", ROLE_MELODY))
        key = (bar, role, pos)
        if key in occupied:
            continue
        occupied.add(key)
        body.append(
            rest_step(
                bar_index=bar,
                position=pos,
                duration=max(0, min(15, int(r.get("duration", 1)))),
                track_role=role,
            )
        )
    body.sort(key=lambda s: (s[6], s[1], s[5], s[0], s[2]))
    out = prefix + body
    if eos is not None:
        out.append(eos)
    return out


def _build_melody(
    rng: random.Random,
    *,
    tonic: int,
    scale: list[int],
    bars: int,
    slots: int,
    genre: str,
    is_minor: bool,
    degrees: list[int],
) -> tuple[list[MelodyNote], list[dict[str, int]]]:
    contour = rng.choice(["arch", "descend", "ascend", "valley", "wave", "pendulum", "motif", "mixed"])
    lo, hi = (55, 81) if genre != "cinematic" else (60, 86)
    register = rng.choice([60, 62, 64, 67])
    scale_pcs = _scale_pcs(tonic, scale)
    pitch = _snap_pitch(register + (tonic % 12) % 7, scale_pcs, lo, hi)
    motif = [
        _snap_pitch(pitch + rng.choice([-5, -3, -2, 0, 2, 3, 4]), scale_pcs, lo, hi)
        for _ in range(rng.choice([3, 4, 5]))
    ]
    notes: list[MelodyNote] = []
    rests: list[dict[str, int]] = []
    occupied: set[tuple[int, int]] = set()
    last_leap_sign = 0
    note_i = 0
    rest_p = 0.28 if genre in {"cinematic", "ambient", "lofi"} else 0.16
    pickup_p = 0.35 if genre in {"cinematic", "lofi", "jazz"} else 0.18

    for bar in range(bars):
        chord_deg = _degree_at_bar(degrees, bar)
        chord_pcs = _triad_pcs(tonic, is_minor, chord_deg)
        phrase_end = (bar + 1) % 2 == 0
        # Whole-bar breath (contextual rest, not a dropped encode gap).
        if rng.random() < (0.12 if genre in {"cinematic", "ambient"} else 0.04):
            rests.append(
                {"bar": bar, "position": 0, "duration": 15, "track_role": ROLE_MELODY}
            )
            continue
        positions = _melody_positions(rng, slots, genre, phrase_end=phrase_end)
        if pickup_p and rng.random() < pickup_p and positions and positions[0] >= 2:
            dur_id = min(3, positions[0] - 1)
            rests.append(
                {"bar": bar, "position": 0, "duration": dur_id, "track_role": ROLE_MELODY}
            )
        for pi, pos in enumerate(positions):
            if (bar, pos) in occupied:
                continue
            # Intra-phrase rest instead of a note.
            if rng.random() < rest_p and not (bar == 0 and pi == 0):
                dur_id = rng.choice([0, 1, 1, 2, 3])
                rests.append(
                    {
                        "bar": bar,
                        "position": pos,
                        "duration": dur_id,
                        "track_role": ROLE_MELODY,
                    }
                )
                occupied.add((bar, pos))
                continue
            sign = _contour_sign(contour, bar, bars, note_i)
            if contour == "motif":
                target = motif[pi % len(motif)]
                if pi == len(positions) - 1:
                    target = _snap_pitch(target, chord_pcs, lo, hi)
                pitch = _snap_pitch(target, scale_pcs, lo, hi)
            else:
                force_step = last_leap_sign != 0
                if force_step:
                    sign = -last_leap_sign
                delta = _sample_interval(rng, sign_hint=sign, force_step=force_step)
                last_leap_sign = 1 if delta >= 7 else (-1 if delta <= -7 else 0)
                target = pitch + delta
                allow = chord_pcs if rng.random() < 0.55 else scale_pcs
                if phrase_end and pi == len(positions) - 1:
                    allow = chord_pcs
                pitch = _snap_pitch(target, allow, lo, hi)
            dur_slots = (
                rng.choice([1, 1, 2, 2, 3, 4])
                if genre != "cinematic"
                else rng.choice([2, 3, 4, 6])
            )
            start = bar * BAR + pos * SIXTEENTH
            dur = min(dur_slots * SIXTEENTH, BAR - pos * SIXTEENTH)
            if dur < SIXTEENTH:
                continue
            vel = int(rng.randint(64, 110) if genre in {"rock", "house"} else rng.randint(58, 96))
            notes.append(MelodyNote(pitch=pitch, velocity=vel, start_tick=start, duration_ticks=dur))
            occupied.add((bar, pos))
            note_i += 1
        if phrase_end:
            for rpos in (12, 14):
                if (bar, rpos) not in occupied and rng.random() < 0.7:
                    rests.append(
                        {
                            "bar": bar,
                            "position": rpos,
                            "duration": 1 if rpos == 12 else 0,
                            "track_role": ROLE_MELODY,
                        }
                    )
                    occupied.add((bar, rpos))
                    break
    if not notes:
        notes.append(
            MelodyNote(
                pitch=_snap_pitch(60 + (tonic % 12), scale_pcs, lo, hi),
                velocity=80,
                start_tick=0,
                duration_ticks=240,
            )
        )
    return notes, rests


def _melody_positions(
    rng: random.Random, slots: int, genre: str, *, phrase_end: bool
) -> list[int]:
    if genre in {"house", "electronic"}:
        pool = [0, 2, 4, 6, 8, 10, 12, 14]
    elif genre in {"lofi", "ambient", "cinematic"}:
        pool = [0, 4, 8, 12]
    else:
        pool = [0, 2, 4, 6, 8, 10, 12, 14]
    if phrase_end:
        pool = [p for p in pool if p < 12] or [0, 4, 8]
    k = max(1, min(slots, len(pool)))
    chosen = sorted(rng.sample(pool, k=k))
    if rng.random() < 0.25 and 0 not in chosen:
        chosen = sorted(chosen + [0])
    return chosen


def _build_bass(
    rng: random.Random,
    *,
    tonic: int,
    scale: list[int],
    bars: int,
    style: str,
    degrees: list[int],
    is_minor: bool,
) -> tuple[list[MelodyNote], list[dict[str, int]]]:
    del is_minor
    notes: list[MelodyNote] = []
    rests: list[dict[str, int]] = []
    for bar in range(bars):
        deg = _degree_at_bar(degrees, bar)
        root_pc = (tonic + scale[deg]) % 12
        fifth_pc = (root_pc + 7) % 12
        base = 36 + root_pc
        if base > 48:
            base -= 12
        fifth = 36 + fifth_pc
        if fifth > 52:
            fifth -= 12
        if style == "roots":
            notes.append(MelodyNote(pitch=base, velocity=90, start_tick=bar * BAR, duration_ticks=960))
            if rng.random() < 0.45:
                notes.append(
                    MelodyNote(pitch=base, velocity=82, start_tick=bar * BAR + 960, duration_ticks=840)
                )
            elif rng.random() < 0.5:
                rests.append(
                    {"bar": bar, "position": 8, "duration": 6, "track_role": ROLE_BASS}
                )
        elif style == "roots_rests":
            if rng.random() > 0.28:
                notes.append(MelodyNote(pitch=base, velocity=88, start_tick=bar * BAR, duration_ticks=720))
            else:
                rests.append(
                    {"bar": bar, "position": 0, "duration": 7, "track_role": ROLE_BASS}
                )
        elif style == "fifth_sparse":
            notes.append(MelodyNote(pitch=base, velocity=86, start_tick=bar * BAR, duration_ticks=1440))
            if rng.random() < 0.35:
                notes.append(
                    MelodyNote(pitch=fifth, velocity=70, start_tick=bar * BAR + 1440, duration_ticks=360)
                )
            else:
                rests.append(
                    {"bar": bar, "position": 12, "duration": 3, "track_role": ROLE_BASS}
                )
        elif style == "root_fifth":
            notes.append(MelodyNote(pitch=base, velocity=92, start_tick=bar * BAR, duration_ticks=840))
            notes.append(MelodyNote(pitch=fifth, velocity=88, start_tick=bar * BAR + 960, duration_ticks=840))
        elif style == "ostinato":
            for s in (0, 4, 8, 12):
                notes.append(
                    MelodyNote(pitch=base, velocity=80, start_tick=bar * BAR + s * SIXTEENTH, duration_ticks=100)
                )
        elif style == "offbeat":
            rests.append(
                {"bar": bar, "position": 0, "duration": 3, "track_role": ROLE_BASS}
            )
            for s in (4, 12):
                notes.append(
                    MelodyNote(pitch=base, velocity=84, start_tick=bar * BAR + s * SIXTEENTH, duration_ticks=200)
                )
        elif style == "walk":
            passing = 36 + (tonic + scale[(deg + 1) % 7]) % 12
            if passing > 50:
                passing -= 12
            notes.append(MelodyNote(pitch=base, velocity=88, start_tick=bar * BAR, duration_ticks=420))
            notes.append(MelodyNote(pitch=passing, velocity=76, start_tick=bar * BAR + 480, duration_ticks=420))
            notes.append(MelodyNote(pitch=fifth, velocity=80, start_tick=bar * BAR + 960, duration_ticks=420))
            notes.append(MelodyNote(pitch=base, velocity=84, start_tick=bar * BAR + 1440, duration_ticks=420))
        elif style == "two_feel":
            notes.append(MelodyNote(pitch=base, velocity=86, start_tick=bar * BAR, duration_ticks=840))
            notes.append(MelodyNote(pitch=fifth, velocity=78, start_tick=bar * BAR + 960, duration_ticks=840))
        elif style == "pump":
            for s in (0, 8):
                notes.append(
                    MelodyNote(pitch=base, velocity=94, start_tick=bar * BAR + s * SIXTEENTH, duration_ticks=360)
                )
        elif style == "pedal":
            pedal = 36 + (tonic % 12)
            notes.append(MelodyNote(pitch=pedal, velocity=78, start_tick=bar * BAR, duration_ticks=1800))
        else:
            notes.append(MelodyNote(pitch=base, velocity=90, start_tick=bar * BAR, duration_ticks=1680))
    return notes, rests


def _build_chords(
    rng: random.Random,
    *,
    tonic: int,
    is_minor: bool,
    bars: int,
    degrees: list[int],
    harm_rhythm: str,
    genre: str,
) -> list[MelodyNote]:
    notes: list[MelodyNote] = []
    add7 = genre == "jazz" and rng.random() < 0.28
    # d2 "slot" = 4 attacks × 3–4 pcs → ~100+ chord notes. Prefer hold/bar/half.
    if harm_rhythm == "slot" and genre != "jazz":
        harm_rhythm = "half"
    for bar in range(bars):
        if genre in {"cinematic", "ambient"} and bar % 2 == 1 and rng.random() < 0.7:
            continue
        if rng.random() < 0.08:
            continue
        deg = _degree_at_bar(degrees, bar)
        triad = _triad_pcs(tonic, is_minor, deg)
        pcs = list(triad[:2])  # root + third
        if rng.random() < 0.58:
            pcs.append(triad[2])
        if add7 and rng.random() < 0.4:
            sc = MINOR_PCS if is_minor else MAJOR_PCS
            pcs.append((tonic + sc[(deg + 6) % 7]) % 12)
        if harm_rhythm == "hold":
            starts = [0]
            dur = 1800
        elif harm_rhythm == "half":
            starts = [0] if rng.random() < 0.35 else [0, 960]
            dur = 840 if len(starts) > 1 else 1680
        elif harm_rhythm == "slot":
            starts = [0, 960] if rng.random() < 0.6 else [0, 480, 960]
            dur = 360
        else:
            starts = [0]
            dur = 1680
        voicing = rng.choice([48, 52, 55])
        for st in starts:
            used: set[int] = set()
            for pc in pcs:
                pitch = voicing + pc
                while pitch < 48:
                    pitch += 12
                while pitch > 72:
                    pitch -= 12
                if pitch in used:
                    continue
                used.add(pitch)
                notes.append(
                    MelodyNote(
                        pitch=pitch,
                        velocity=rng.randint(52, 74),
                        start_tick=bar * BAR + st,
                        duration_ticks=dur,
                    )
                )
    return notes


__all__ = [
    "KEYS",
    "DEGREE_PROGRESSIONS",
    "attach_rests_to_tes1_steps",
    "make_diverse_synthetic_example",
]
