"""
Keepable arrangement helpers (Phase 1) — plan-faithful recipes, not new model tokens.

- Section presence masks (thin intro / full chorus)
- Chord MIDI from plan progression + rhythmPattern
- Genre drum grooves
- Bass tied to current chord roots
"""

from __future__ import annotations

import re
from typing import Any

PPQ = 480
TICKS_PER_BAR = PPQ * 4

# Roman / chord token → scale degree (major reference); minor handled via mode flag
_ROMAN_DEG = {
    "i": 0,
    "ii": 2,
    "iii": 4,
    "iv": 5,
    "v": 7,
    "vi": 9,
    "vii": 11,
    "bii": 1,
    "biii": 3,
    "bvi": 8,
    "bvii": 10,
}


def _note(
    nid: str,
    pitch: int,
    start: int,
    dur: int,
    vel: int,
    channel: int,
) -> dict[str, Any]:
    return {
        "id": nid,
        "startTick": int(start),
        "durationTicks": max(1, int(dur)),
        "pitch": max(0, min(127, int(pitch))),
        "velocity": max(1, min(127, int(vel))),
        "channel": channel,
    }


def parse_chord_token(token: str, *, root_pc: int, minor: bool) -> tuple[int, list[int]]:
    """
    Return (chord_root_pc, chord_tones_as_pitch_classes relative absolute).
    Supports Am, Cmaj7, F, I, vi, Dm7, etc.
    """
    raw = str(token).strip()
    if not raw:
        return root_pc, [root_pc, (root_pc + 3) % 12, (root_pc + 7) % 12]

    # Roman numeral
    m = re.match(r"^([b#]?)(vii|vi|iv|iii|ii|i|v)(ø|dim|aug|maj|min|m|°)?7?$", raw, re.I)
    if m:
        deg = _ROMAN_DEG.get((m.group(1) + m.group(2)).lower(), 0)
        chord_root = (root_pc + deg) % 12
        quality = (m.group(3) or "").lower()
        is_min = quality in ("m", "min", "dim", "ø", "°") or (
            not quality and m.group(2).islower()
        )
        third = 3 if is_min or (minor and not quality and m.group(2).islower()) else 4
        if quality in ("dim", "ø", "°"):
            fifth = 6
        elif quality == "aug":
            fifth = 8
        else:
            fifth = 7
        return chord_root, [chord_root, (chord_root + third) % 12, (chord_root + fifth) % 12]

    # Named chord: letter + accidental + quality
    m2 = re.match(r"^([A-Ga-g])([#b]?)(.*)$", raw)
    if m2:
        letter = m2.group(1).upper()
        acc = m2.group(2)
        rest = (m2.group(3) or "").lower()
        pc_map = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
        chord_root = pc_map.get(letter, root_pc)
        if acc == "#":
            chord_root = (chord_root + 1) % 12
        elif acc == "b":
            chord_root = (chord_root - 1) % 12
        is_min = "m" in rest and "maj" not in rest and "dim" not in rest
        if "dim" in rest:
            third, fifth = 3, 6
        elif "aug" in rest:
            third, fifth = 4, 8
        elif is_min:
            third, fifth = 3, 7
        else:
            third, fifth = 4, 7
        tones = [chord_root, (chord_root + third) % 12, (chord_root + fifth) % 12]
        if "7" in rest:
            tones.append((chord_root + (10 if is_min or "dom" in rest or rest.endswith("7") else 11)) % 12)
        return chord_root, tones

    # Fallback degree cycle
    return root_pc, [root_pc, (root_pc + (3 if minor else 4)) % 12, (root_pc + 7) % 12]


def plan_progression_tokens(production_plan: dict[str, Any] | None, *, minor: bool) -> list[str]:
    harm = (production_plan or {}).get("harmony") or {}
    prog = harm.get("progression") if isinstance(harm, dict) else None
    if isinstance(prog, list) and prog:
        return [str(x) for x in prog]
    return ["i", "bVII", "bVI", "bVII"] if minor else ["I", "V", "vi", "IV"]


def rhythm_pattern_name(production_plan: dict[str, Any] | None) -> str:
    harm = (production_plan or {}).get("harmony") or {}
    if isinstance(harm, dict) and harm.get("rhythmPattern"):
        return str(harm["rhythmPattern"]).lower()
    return "sustain"


def _normalize_section_kind(kind: str) -> str:
    k = str(kind or "verse").lower()
    if k in ("breakdown", "break"):
        return "break"
    if k == "other":
        return "build"
    if k == "pre_chorus":
        return "verse"
    if k == "drop":
        return "chorus"
    return k


def section_presence_mask(
    regions: list[dict[str, Any]],
    *,
    bars: int,
    track_type: str,
    energy: float,
    active_in: list[str] | None = None,
) -> list[bool]:
    """
    Per-bar activity: True = play notes this bar.
    When active_in is set (orchestration decision), it wins over generic recipes.
    """
    active = [True] * bars
    if not regions:
        # No structure: still thin first bar for pads/fx feel
        if track_type in ("pads", "fx") and bars >= 2:
            active[0] = False
        return active

    kind_by_bar: list[str] = ["verse"] * bars
    for reg in regions:
        span = reg.get("span") or {}
        start = int(span.get("startTick") or 0)
        length = int(span.get("lengthTicks") or 0)
        kind = str(reg.get("kind") or "verse").lower()
        b0 = start // TICKS_PER_BAR
        b1 = max(b0 + 1, (start + length + TICKS_PER_BAR - 1) // TICKS_PER_BAR)
        for b in range(max(0, b0), min(bars, b1)):
            kind_by_bar[b] = kind

    if active_in:
        allowed = {_normalize_section_kind(x) for x in active_in}
        for b, kind in enumerate(kind_by_bar):
            active[b] = _normalize_section_kind(kind) in allowed
        return active

    for b, kind in enumerate(kind_by_bar):
        if kind in ("intro", "build"):
            if track_type == "drums":
                active[b] = energy >= 0.45  # hats-only feel handled in drum recipe via mask density
            elif track_type == "bass":
                active[b] = False
            elif track_type == "pads":
                active[b] = True
            elif track_type == "chords":
                active[b] = energy >= 0.5
            elif track_type == "fx":
                active[b] = False
            elif track_type in ("melody", "lead"):
                active[b] = b > 0 or energy < 0.4
        elif kind in ("outro", "breakdown", "break"):
            if track_type == "drums":
                active[b] = b % 2 == 0
            elif track_type == "bass":
                active[b] = False
            elif track_type == "fx":
                active[b] = True
        elif kind == "chorus":
            active[b] = True
        else:  # verse / other
            if track_type == "pads":
                active[b] = energy >= 0.35
            elif track_type == "fx":
                active[b] = False
    return active


def filter_notes_by_mask(
    notes: list[dict[str, Any]],
    mask: list[bool],
    *,
    ppq: int = PPQ,
) -> list[dict[str, Any]]:
    if not notes or not mask:
        return notes
    tpb = ppq * 4
    out: list[dict[str, Any]] = []
    for n in notes:
        bar = int(n["startTick"]) // tpb
        if 0 <= bar < len(mask) and not mask[bar]:
            continue
        out.append(n)
    return out


def chord_notes_from_plan(
    bars: int,
    root: int,
    *,
    minor: bool,
    energy: float,
    production_plan: dict[str, Any] | None,
    ppq: int = PPQ,
    variant: int = 0,
) -> list[dict[str, Any]]:
    tokens = plan_progression_tokens(production_plan, minor=minor)
    pattern = rhythm_pattern_name(production_plan)
    # Seeded rhythm variant when plan pattern is generic
    rhythm_pool = ("sustain", "stab", "arp")
    if pattern in ("", "sustain", "on-the-beat", "pad", "slow pad", "slowpad"):
        pattern = rhythm_pool[int(variant) % len(rhythm_pool)]
    notes: list[dict[str, Any]] = []
    tpb = ppq * 4
    n = 0
    for bar in range(bars):
        token = tokens[bar % len(tokens)]
        chord_root, tones = parse_chord_token(token, root_pc=root, minor=minor)
        base = bar * tpb
        vel = int(55 + 20 * energy)
        if pattern in ("stab", "stabs", "on-the-beat", "driving"):
            beats = (0, 2) if variant % 2 == 0 else (0, 1, 2)
            for beat in beats:
                for pc in tones[:3]:
                    notes.append(
                        _note(
                            f"nte.chd.{n}",
                            48 + pc + 12,
                            base + beat * ppq,
                            ppq // 2,
                            vel,
                            2,
                        )
                    )
                    n += 1
        elif pattern in ("arpeggio", "arp", "laid-back", "swing"):
            steps = [0, ppq // 2, ppq, ppq + ppq // 2]
            if variant % 3 == 1:
                steps = [0, ppq, 2 * ppq, 3 * ppq]
            elif variant % 3 == 2:
                steps = [ppq // 2, ppq, ppq + ppq // 2, 2 * ppq + ppq // 2]
            for i, pc in enumerate(tones[:4]):
                notes.append(
                    _note(
                        f"nte.chd.{n}",
                        60 + pc,
                        base + steps[i % len(steps)],
                        ppq // 2,
                        vel - 5,
                        2,
                    )
                )
                n += 1
        else:  # sustain / pad / default
            for pc in tones[:3]:
                notes.append(
                    _note(
                        f"nte.chd.{n}",
                        48 + pc + 12,
                        base,
                        tpb - ppq // 4,
                        vel,
                        2,
                    )
                )
                n += 1
    return notes


def bass_notes_from_chords(
    bars: int,
    root: int,
    *,
    minor: bool,
    energy: float,
    production_plan: dict[str, Any] | None,
    model_pitches: list[int] | None = None,
    ppq: int = PPQ,
) -> list[dict[str, Any]]:
    tokens = plan_progression_tokens(production_plan, minor=minor)
    notes: list[dict[str, Any]] = []
    tpb = ppq * 4
    pool = model_pitches or []
    for bar in range(bars):
        token = tokens[bar % len(tokens)]
        chord_root, _tones = parse_chord_token(token, root_pc=root, minor=minor)
        base = bar * tpb
        # Prefer model pitch octave-folded to bass register matching chord root
        if pool:
            raw = pool[bar % len(pool)]
            pitch = 36 + (chord_root % 12)
            # nudge toward pool contour
            pitch = 36 + ((raw % 12) if abs((raw % 12) - chord_root) <= 3 else chord_root)
        else:
            pitch = 36 + chord_root
        fifth = 36 + ((chord_root + 7) % 12)
        notes.append(_note(f"nte.bass.{bar}.0", pitch, base, ppq, int(70 + 25 * energy), 1))
        notes.append(
            _note(f"nte.bass.{bar}.1", fifth if energy >= 0.55 else pitch, base + 2 * ppq, ppq, int(65 + 20 * energy), 1)
        )
    return notes


def drum_groove(
    bars: int,
    energy: float,
    *,
    genre: str,
    production_plan: dict[str, Any] | None = None,
    ppq: int = PPQ,
    variant: int = 0,
) -> list[dict[str, Any]]:
    g = genre.lower().replace(" ", "")
    plan_tracks = (production_plan or {}).get("tracks") if production_plan else None
    complexity = 0.5
    if isinstance(plan_tracks, list):
        for t in plan_tracks:
            if isinstance(t, dict) and str(t.get("type")) == "drums":
                complexity = float(t.get("density") or t.get("complexity") or 0.5)
                break

    notes: list[dict[str, Any]] = []
    tpb = ppq * 4
    n = 0
    v = int(variant) % 3

    def add(pitch: int, t: int, dur: int, vel: int) -> None:
        nonlocal n
        notes.append(_note(f"nte.drm.{n}", pitch, t, dur, vel, 9))
        n += 1

    for bar in range(bars):
        base = bar * tpb
        if g in ("ambient", "cinematic"):
            # sparse kicks + soft hats
            if bar % 2 == 0 or v == 1:
                add(36, base, ppq // 4, int(70 + 15 * energy))
            if v == 2 and bar % 2 == 1:
                add(36, base + 2 * ppq, ppq // 4, int(60 + 10 * energy))
            for s in range(0, tpb, ppq):
                add(42, base + s + ppq // 2, ppq // 8, int(35 + 20 * energy))
        elif g in ("lofi", "chill"):
            if v == 0:
                add(36, base, ppq // 4, int(80 + 15 * energy))
                add(36, base + 2 * ppq + ppq // 2, ppq // 4, int(70 + 10 * energy))
                add(38, base + 2 * ppq, ppq // 4, int(75 + 15 * energy))
            elif v == 1:
                # Drier boom-bap pocket
                add(36, base, ppq // 4, int(82 + 12 * energy))
                add(36, base + 3 * ppq // 2, ppq // 4, int(68 + 10 * energy))
                add(38, base + 2 * ppq, ppq // 4, int(78 + 12 * energy))
            else:
                # Half-time feel
                add(36, base, ppq // 4, int(85 + 10 * energy))
                add(38, base + 2 * ppq, ppq // 4, int(80 + 10 * energy))
            step = ppq // 2
            for s in range(0, tpb, step):
                if s % ppq != 0 or v == 2:
                    add(42, base + s, step // 2, int(40 + 25 * energy))
        elif g in ("synthwave", "electronic", "house", "techno", "edm"):
            for beat in range(4):
                add(36, base + beat * ppq, ppq // 4, int(90 + 20 * energy))
            snare_beats = (1, 3) if v != 2 else (1, 2, 3)
            for sb in snare_beats:
                add(38, base + sb * ppq, ppq // 4, int(85 + 15 * energy))
            step = ppq // 2 if complexity < 0.7 else ppq // 4
            if v == 1:
                step = ppq // 4
            for s in range(0, tpb, step):
                add(42, base + s, step // 2, int(50 + 30 * energy))
        elif g in ("jazz",):
            add(36, base, ppq // 4, int(75 + 10 * energy))
            add(38, base + 2 * ppq, ppq // 4, int(70 + 15 * energy))
            ride = (0, ppq + ppq // 3, 2 * ppq, 3 * ppq + ppq // 3)
            if v == 1:
                ride = (0, ppq, 2 * ppq, 3 * ppq)
            elif v == 2:
                ride = (0, ppq // 2, ppq + ppq // 3, 2 * ppq, 2 * ppq + ppq // 2, 3 * ppq + ppq // 3)
            for s in ride:
                add(51, base + s, ppq // 6, int(45 + 20 * energy))
        elif g in ("hiphop", "trap"):
            add(36, base, ppq // 4, int(95 + 10 * energy))
            if v != 1:
                add(36, base + ppq + ppq // 2, ppq // 4, int(80 + 10 * energy))
            add(38, base + 2 * ppq, ppq // 4, int(90 + 10 * energy))
            hat_step = ppq // 4 if v == 2 else ppq // 2
            for s in range(0, tpb, hat_step):
                add(42, base + s, hat_step // 2, int(45 + 25 * energy))
        else:  # pop / rock / default
            add(36, base, ppq // 4, int(90 + 15 * energy))
            kick2 = 2 * ppq if v != 1 else 2 * ppq + ppq // 2
            add(36, base + kick2, ppq // 4, int(85 + 15 * energy))
            add(38, base + ppq, ppq // 4, int(88 + 12 * energy))
            add(38, base + 3 * ppq, ppq // 4, int(88 + 12 * energy))
            for s in range(0, tpb, ppq // 2):
                add(42, base + s, ppq // 4, int(50 + 25 * energy))
    return notes


def pad_notes_sectioned(
    bars: int,
    root: int,
    degrees: list[int],
    energy: float,
    mask: list[bool],
    ppq: int = PPQ,
    variant: int = 0,
    regions: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    notes: list[dict[str, Any]] = []
    tpb = ppq * 4
    dens = int(variant) % 3
    kind_by_bar: list[str] = ["verse"] * bars
    if regions:
        for reg in regions:
            span = reg.get("span") or {}
            start = int(span.get("startTick") or 0)
            length = int(span.get("lengthTicks") or 0)
            kind = str(reg.get("kind") or "verse").lower()
            b0 = start // tpb
            b1 = max(b0 + 1, (start + length + tpb - 1) // tpb)
            for b in range(max(0, b0), min(bars, b1)):
                kind_by_bar[b] = kind

    b = 0
    idx = 0
    while b < bars:
        if not mask[b]:
            b += 1
            continue
        start_b = b
        kind = kind_by_bar[b]
        while b < bars and mask[b] and kind_by_bar[b] == kind:
            b += 1
        if dens == 1 and (start_b % 2 == 1):
            continue
        start = start_b * tpb
        length = (b - start_b) * tpb
        if dens == 2 or kind in ("intro", "outro", "verse"):
            length = max(tpb, min(length, tpb * (2 if kind == "verse" else 1)))
        pcs = [root, degrees[2], degrees[4]]
        if dens == 2 or kind in ("intro", "outro"):
            pcs = pcs[:2]
        vel = int(35 + 20 * energy)
        if kind in ("intro", "outro"):
            vel = max(20, vel - 10)
        elif kind == "verse":
            vel = max(22, vel - 4)
        for i, pc in enumerate(pcs):
            notes.append(
                _note(
                    f"nte.pad.{idx}.{i}",
                    48 + pc,
                    start,
                    length,
                    vel,
                    3,
                )
            )
        idx += 1
    return notes


def reinforce_motif_echo(notes: list[Any], *, bars: int, ppq: int = PPQ) -> list[Any]:
    """
    Phase 2: if later bars are sparse, echo the first motif cell using the same
    model pitches/velocities/durations (no new invented pitches).
    Works on MelodyNote dataclass instances.
    """
    if bars < 8 or len(notes) < 3:
        return list(notes)
    ordered = sorted(notes, key=lambda n: (n.start_tick, n.pitch))
    motif = ordered[:3]
    tpb = ppq * 4
    shift = 4 * tpb
    max_tick = bars * tpb
    # Only echo if nothing already near the echo window
    if any(shift <= n.start_tick < shift + tpb for n in ordered):
        return list(ordered)
    out = list(ordered)
    for n in motif:
        start = n.start_tick + shift
        if start >= max_tick:
            continue
        dur = min(n.duration_ticks, max_tick - start)
        if dur <= 0:
            continue
        # Construct same type
        cls = type(n)
        out.append(
            cls(
                pitch=n.pitch,
                velocity=n.velocity,
                start_tick=start,
                duration_ticks=dur,
            )
        )
    return sorted(out, key=lambda n: (n.start_tick, n.pitch))


def compute_ownership(
    *,
    melody_source: str,
    track_types: list[str],
    bass_from_model: bool = False,
) -> dict[str, Any]:
    """
    Rough ownership %: lead fully model when model_generated; other tracks template
    unless flagged. Used for Producer Brain honesty.
    """
    per_track: dict[str, float] = {}
    for t in track_types:
        if t in ("melody", "lead"):
            per_track[t] = 100.0 if melody_source == "model_generated" else 0.0
        elif t == "bass" and bass_from_model:
            per_track[t] = 100.0
        else:
            per_track[t] = 0.0  # recipe / template
    vals = list(per_track.values()) or [0.0]
    overall = round(sum(vals) / len(vals), 1)
    lead = per_track.get("melody", per_track.get("lead", 0.0))
    return {
        "overallPct": overall,
        "leadPct": lead,
        "perTrack": per_track,
        "honest": melody_source == "model_generated" and lead >= 99.0,
    }
