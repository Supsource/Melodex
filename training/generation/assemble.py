"""Assemble / detokenize Project Foundation Model outputs into CorpusDocument JSON.

Preserves arrangement structure:
  - section regions from ProductionPlan.structure
  - clip boundaries (split at silence / phrase gaps — not one continuous clip)
  - empty gap clips for track silence (entrances / exits)
  - regionId links on clips

Does NOT hardcode intros/choruses or fake sparse layering rules.
Track set comes from the ProductionPlan (planner); note material from model pitches.
"""

from __future__ import annotations

import hashlib
from typing import Any

from generation.structured_request import StructuredGenerationRequest

PPQ = 480

# Melodex tokenizer densified ranges
PITCH_TYPE_START = 100
VELOCITY_TYPE_START = 228

# type → (role_id, name, instrument_id, channel)
TRACK_TYPE_SPEC: dict[str, tuple[str, str, str, int]] = {
    "drums": ("role.drums", "Drums", "instrument.percussion.kit", 9),
    "bass": ("role.bass", "Bass", "instrument.bass.electric_finger", 1),
    "chords": ("role.harmony", "Keys", "instrument.piano.electric", 2),
    "pads": ("role.pad", "Pads", "instrument.synth.pad_new_age", 3),
    "melody": ("role.lead", "Lead", "instrument.synth.lead_square", 0),
    "lead": ("role.lead", "Lead", "instrument.synth.lead_square", 0),
    "fx": ("role.fx", "FX", "instrument.fx.atmosphere", 4),
    "guitar": ("role.harmony", "Guitar", "guitar_jazz", 7),
}

# Free-text / studio InstrumentId hints → (display_name, corpus_or_studio_id)
# Studio IDs are passed through as-is so the TS bridge can use them directly.
_HINT_INSTRUMENT_MAP: list[tuple[tuple[str, ...], str, str]] = [
    # (needles, display_name, instrument_id) — longer / specific needles first
    (("vinylkit",), "Vinyl Kit", "vinylKit"),
    (("dustydrums", "dustykit"), "Dusty Drums", "dustyDrums"),
    (("lofibreak", "breakbeat"), "Lo-fi Breakbeat", "lofiBreakbeat"),
    (("trapkit",), "Trap Kit", "trapKit"),
    (("boombap", "boombapkit"), "Boom Bap Kit", "boomBapKit"),
    (("housekit",), "House Kit", "houseKit"),
    (("bigroom", "bigroomkit"), "Big Room Kit", "bigRoomKit"),
    (("jazzbrush", "brushkit"), "Jazz Brush Kit", "jazzBrushKit"),
    (("swingkit",), "Swing Kit", "swingKit"),
    (("rockkit",), "Rock Kit", "rockKit"),
    (("cinematicdrum", "epictaik"), "Cinematic Drums", "cinematicDrums"),
    (("808drum", "808kit"), "808 Drums", "808Drums"),
    (("drumlofi", "lofikit"), "Lo-fi Kit", "drum_lofi"),
    (("drumacoustic", "acoustickit"), "Acoustic Kit", "drum_acoustic"),
    (("drumtrap",), "Trap Kit", "drum_trap"),
    (("drumhouse",), "House Kit", "drum_house"),
    (("lofisub", "lofisubbass"), "Lo-fi Sub", "lofiSubBass"),
    (("warmtape", "warmtapebass", "tapebass"), "Warm Tape Bass", "warmTapeBass"),
    (("808bass",), "808 Bass", "808Bass"),
    (("uprightbass", "upright"), "Upright Bass", "uprightBass"),
    (("sawbass",), "Saw Bass", "sawBass"),
    (("reesebass", "reese"), "Reese Bass", "reeseBass"),
    (("futurebass",), "Future Bass", "futureBass"),
    (("basssub", "subbass"), "Sub Bass", "bass_sub"),
    (("bassfinger", "electricbass", "electricb"), "Electric Bass", "bass_finger"),
    (("bassround",), "Round Bass", "bass_round"),
    (("rhodes", "electricpiano", "epiano"), "Rhodes", "rhodes"),
    (("feltpiano", "felt"), "Felt Piano", "feltPiano"),
    (("detunedpiano", "detuned"), "Detuned Piano", "detunedPiano"),
    (("grandpiano", "acousticpiano"), "Grand Piano", "grandPiano"),
    (("jazzpiano",), "Jazz Piano", "jazzPiano"),
    (("hiphopkeys", "hiphopkey"), "Hip-Hop Keys", "hiphopKeys"),
    (("pianoneo", "neopiano"), "Neo Piano", "piano_neo"),
    (("harmonium",), "Harmonium", "harmonium"),
    (("guitarjazz", "jazzguitar"), "Jazz Guitar", "guitar_jazz"),
    (("guitaracoustic", "acousticguitar"), "Acoustic Guitar", "guitar_acoustic"),
    (("guitarmuted", "mutedguitar"), "Muted Guitar", "guitar_muted"),
    (("guitarelectric", "electricguitar"), "Electric Guitar", "guitar_electric"),
    (("leadelectricguitar",), "Lead Guitar", "leadElectricGuitar"),
    (("stringensemble",), "String Ensemble", "stringEnsemble"),
    (("darktrappad",), "Dark Trap Pad", "darkTrapPad"),
    (("tapepad",), "Tape Pad", "tapePad"),
    (("analogpad",), "Analog Pad", "analogPad"),
    (("vintagepad",), "Vintage Pad", "vintagePad"),
    (("sidechainpad", "sidechain"), "Sidechain Pad", "sidechainPad"),
    (("airypad",), "Airy Pad", "airyPad"),
    (("atmospad",), "Atmos Pad", "atmosPad"),
    (("darkpad",), "Dark Pad", "darkPad"),
    (("ambientpad",), "Ambient Pad", "ambientPad"),
    (("spacepad",), "Space Pad", "spacePad"),
    (("shimmerpad", "shimmer"), "Shimmer Pad", "shimmerPad"),
    (("warmpad", "padwarm"), "Warm Pad", "warmPad"),
    (("padglass", "glasspad"), "Glass Pad", "pad_glass"),
    (("softlead",), "Soft Lead", "softLead"),
    (("belllead", "lofibell"), "Bell Lead", "bellLead"),
    (("traplead",), "Trap Lead", "trapLead"),
    (("supersaw", "supersawlead"), "Supersaw Lead", "supersawLead"),
    (("pluckylead", "plucky"), "Plucky Lead", "pluckyLead"),
    (("saxophone", "altosax"), "Saxophone", "saxophone"),
    (("trumpet",), "Trumpet", "trumpet"),
    (("bansuri", "bansuriflute"), "Bansuri", "bansuriFlute"),
    (("sitar",), "Sitar", "sitar"),
    (("organ",), "Organ", "organ"),
]


def _normalize_hint(hint: str) -> str:
    return hint.lower().replace(" ", "").replace("-", "").replace("_", "")


def _instrument_from_hint(
    hint: str,
    fallback_name: str,
    fallback_instrument: str,
) -> tuple[str, str]:
    """Map instrumentHint (studio id or free text) → (display_name, instrument_id)."""
    raw = hint.strip()
    if not raw:
        return fallback_name, fallback_instrument
    # Pass through exact studio-looking ids (camelCase / snake without instrument. prefix)
    if "." not in raw and " " not in raw and raw[0].isalpha():
        # Likely already a studio InstrumentId
        if any(c.isupper() for c in raw) or "_" in raw or raw in {
            "rhodes",
            "organ",
            "vinylKit",
            "warmPad",
            "tapePad",
            "softLead",
        }:
            return raw[:24], raw

    norm = _normalize_hint(raw)
    for needles, name, instrument_id in _HINT_INSTRUMENT_MAP:
        if any(n in norm for n in needles):
            return name, instrument_id

    if "pad" in norm:
        return "Pads", "warmPad"
    if "piano" in norm:
        return "Piano", "grandPiano"
    if "bass" in norm:
        return "Bass", "bass_finger"
    if "kit" in norm or "drum" in norm:
        return "Drums", "vinylKit"
    return fallback_name, fallback_instrument

SECTION_KIND_MAP: dict[str, str] = {
    "intro": "intro",
    "verse": "verse",
    "chorus": "chorus",
    "bridge": "bridge",
    "outro": "outro",
    "build": "other",
    "break": "breakdown",
    "pre_chorus": "pre_chorus",
}


def pitch_from_type_id(type_id: int) -> int | None:
    if PITCH_TYPE_START <= type_id <= PITCH_TYPE_START + 127:
        return type_id - PITCH_TYPE_START
    return None


def velocity_from_type_id(type_id: int) -> int | None:
    if VELOCITY_TYPE_START <= type_id <= VELOCITY_TYPE_START + 127:
        return type_id - VELOCITY_TYPE_START
    return None


def extract_pitches_from_type_ids(type_ids: list[int]) -> list[int]:
    out: list[int] = []
    for tid in type_ids:
        p = pitch_from_type_id(int(tid))
        if p is not None:
            out.append(p)
    return out


def _stable_id(prefix: str, *parts: str) -> str:
    h = hashlib.sha1("|".join(parts).encode("utf-8")).hexdigest()[:10]
    return f"{prefix}.{h}"


def _genre_id(genre: str) -> str:
    g = genre.lower().replace(" ", "")
    mapping = {
        "house": "genre.electronic",
        "techno": "genre.electronic",
        "electronic": "genre.electronic",
        "lofi": "genre.lofi",
        "pop": "genre.pop",
        "rock": "genre.rock",
        "jazz": "genre.jazz",
        "classical": "genre.classical",
        "hiphop": "genre.hiphop",
        "cinematic": "genre.cinematic",
        "ambient": "genre.ambient",
        "synthwave": "genre.electronic",
        "trap": "genre.hiphop",
    }
    return mapping.get(g, "genre.electronic")


def _mood_id(mood: str) -> str:
    m = mood.lower().replace(" ", "")
    mapping = {
        "happy": "mood.happy",
        "sad": "mood.sad",
        "dark": "mood.dark",
        "epic": "mood.epic",
        "chill": "mood.chill",
        "cinematic": "mood.cinematic",
        "romantic": "mood.romantic",
        "tense": "mood.tense",
        "energetic": "mood.happy",
        "melodic": "mood.chill",
        "groovy": "mood.happy",
        "relaxed": "mood.chill",
    }
    return mapping.get(m, "mood.happy")


def _key_root_pc(key: str | None) -> int:
    if not key:
        return 0
    token = key.strip().split()[0]
    table = {
        "C": 0,
        "C#": 1,
        "Db": 1,
        "D": 2,
        "D#": 3,
        "Eb": 3,
        "E": 4,
        "F": 5,
        "F#": 6,
        "Gb": 6,
        "G": 7,
        "G#": 8,
        "Ab": 8,
        "A": 9,
        "A#": 10,
        "Bb": 10,
        "B": 11,
    }
    return table.get(token, 0)


def _is_minor(key: str | None) -> bool:
    if not key:
        return False
    return "min" in key.lower()


def _scale_degrees(root: int, minor: bool) -> list[int]:
    intervals = [0, 2, 3, 5, 7, 8, 10] if minor else [0, 2, 4, 5, 7, 9, 11]
    return [(root + i) % 12 for i in intervals]


def _quantize_to_scale(midi: int, degrees: list[int]) -> int:
    pc = midi % 12
    best = min(degrees, key=lambda d: min((pc - d) % 12, (d - pc) % 12))
    return midi - pc + best


def _note(
    nid: str, pitch: int, start: int, dur: int, vel: int, channel: int
) -> dict[str, Any]:
    return {
        "id": nid,
        "startTick": start,
        "durationTicks": max(1, dur),
        "pitch": int(pitch),
        "velocity": max(1, min(127, int(vel))),
        "channel": channel,
    }


def _drum_pattern(bars: int, energy: float, ppq: int = PPQ) -> list[dict[str, Any]]:
    notes: list[dict[str, Any]] = []
    ticks_per_bar = ppq * 4
    step = ppq // 2
    n = 0
    for bar in range(bars):
        base = bar * ticks_per_bar
        for beat in range(4):
            t = base + beat * ppq
            notes.append(_note(f"nte.drm.k.{n}", 36, t, ppq // 4, int(90 + 20 * energy), 9))
            n += 1
            if beat in (1, 3):
                notes.append(
                    _note(f"nte.drm.s.{n}", 38, t, ppq // 4, int(85 + 15 * energy), 9)
                )
                n += 1
        for s in range(0, ticks_per_bar, step):
            notes.append(
                _note(
                    f"nte.drm.h.{n}",
                    42,
                    base + s,
                    step // 2,
                    int(50 + 30 * energy),
                    9,
                )
            )
            n += 1
    return notes


def _bass_notes(
    bars: int,
    pitches: list[int],
    root: int,
    degrees: list[int],
    energy: float,
    ppq: int = PPQ,
) -> list[dict[str, Any]]:
    notes: list[dict[str, Any]] = []
    ticks_per_bar = ppq * 4
    pool = pitches or [36 + root, 36 + degrees[4], 36 + degrees[2]]
    for bar in range(bars):
        base = bar * ticks_per_bar
        for i, beat in enumerate((0, 2)):
            raw = pool[(bar * 2 + i) % len(pool)]
            pitch = _quantize_to_scale(36 + (raw % 24), degrees)
            notes.append(
                _note(
                    f"nte.bass.{bar}.{i}",
                    pitch,
                    base + beat * ppq,
                    ppq,
                    int(70 + 25 * energy),
                    1,
                )
            )
    return notes


def _is_minor_from_degrees(degrees: list[int]) -> bool:
    return 3 in [(degrees[i] - degrees[0]) % 12 for i in range(len(degrees))]


def _chord_notes(
    bars: int,
    root: int,
    degrees: list[int],
    energy: float,
    ppq: int = PPQ,
) -> list[dict[str, Any]]:
    progression = [0, 4, 5, 3] if not _is_minor_from_degrees(degrees) else [0, 3, 4, 5]
    notes: list[dict[str, Any]] = []
    ticks_per_bar = ppq * 4
    n = 0
    for bar in range(bars):
        deg = progression[bar % len(progression)]
        chord_root = (root + deg) % 12
        triad = [chord_root, (chord_root + 3) % 12, (chord_root + 7) % 12]
        if deg in (0, 4) and not _is_minor_from_degrees(degrees):
            triad = [chord_root, (chord_root + 4) % 12, (chord_root + 7) % 12]
        start = bar * ticks_per_bar
        for pc in triad:
            notes.append(
                _note(
                    f"nte.chd.{n}",
                    48 + pc + 12,
                    start,
                    ticks_per_bar - ppq // 4,
                    int(55 + 20 * energy),
                    2,
                )
            )
            n += 1
    return notes


def _lead_notes(
    bars: int,
    pitches: list[int],
    degrees: list[int],
    energy: float,
    ppq: int = PPQ,
) -> list[dict[str, Any]]:
    notes: list[dict[str, Any]] = []
    ticks_per_bar = ppq * 4
    step = ppq // 2
    pool = pitches or [60 + d for d in degrees]
    n = 0
    for bar in range(bars):
        base = bar * ticks_per_bar
        steps = 4 if energy < 0.5 else 8
        for i in range(steps):
            raw = pool[(bar * steps + i) % len(pool)]
            pitch = _quantize_to_scale(60 + (raw % 24), degrees)
            notes.append(
                _note(
                    f"nte.lead.{n}",
                    pitch,
                    base + i * (ticks_per_bar // steps),
                    step,
                    int(65 + 30 * energy),
                    0,
                )
            )
            n += 1
    return notes


def _pad_notes(
    bars: int, root: int, degrees: list[int], energy: float, ppq: int = PPQ
) -> list[dict[str, Any]]:
    notes: list[dict[str, Any]] = []
    length = bars * ppq * 4
    for i, pc in enumerate([root, degrees[2], degrees[4]]):
        notes.append(
            _note(
                f"nte.pad.{i}",
                48 + pc,
                0,
                length,
                int(35 + 20 * energy),
                3,
            )
        )
    return notes


def _fx_notes(bars: int, energy: float, ppq: int = PPQ) -> list[dict[str, Any]]:
    if energy < 0.55:
        return []
    notes: list[dict[str, Any]] = []
    for bar in (bars // 2 - 1, bars - 1):
        if bar < 0:
            continue
        start = bar * ppq * 4 + ppq * 2
        notes.append(_note(f"nte.fx.{bar}", 84, start, ppq * 2, 40, 4))
    return notes


def _resolve_track_specs(
    request: StructuredGenerationRequest,
    production_plan: dict[str, Any] | None,
) -> list[tuple[str, str, str, str, int]]:
    """
    Returns list of (track_type, role, name, instrument, channel).
    Prefer ProductionPlan.tracks; genre-aware defaults when absent.
    Lead is NOT forced for lofi/ambient.
    """
    plan_tracks = (production_plan or {}).get("tracks") if production_plan else None
    if isinstance(plan_tracks, list) and len(plan_tracks) > 0:
        specs: list[tuple[str, str, str, str, int]] = []
        seen: set[str] = set()
        for item in plan_tracks:
            if not isinstance(item, dict):
                continue
            t = str(item.get("type") or "other").lower()
            if t in ("other",):
                continue
            # Deduplicate by role family (allow guitar as distinct from chords)
            family = "lead" if t in ("melody", "lead") else t
            if t in ("pads", "ambient", "ambient_pad", "synth"):
                family = "texture"
            if family in seen:
                continue
            seen.add(family)
            spec_type = t if t in TRACK_TYPE_SPEC else ("pads" if family == "texture" else t)
            base = TRACK_TYPE_SPEC.get(spec_type)
            if not base:
                continue
            role, name, instrument, channel = base
            hint = item.get("instrumentHint")
            if isinstance(hint, str) and hint.strip():
                name, instrument = _instrument_from_hint(hint, name, instrument)
            specs.append((spec_type, role, name, instrument, channel))
        if specs:
            return specs

    genre = request.genre.lower()
    if "lofi" in genre or "lo-fi" in genre or "ambient" in genre:
        types = ["drums", "bass", "chords", "pads"]
    elif "ballad" in genre or "piano" in (request.prompt or "").lower():
        types = ["drums", "bass", "chords", "pads"]
    else:
        types = ["drums", "bass", "chords", "melody", "pads"]

    # Optional lead only when prompt clearly asks
    prompt = (request.prompt or "").lower()
    wants_lead = any(
        w in prompt
        for w in ("lead", "melody", "hook", "vocal-like", "solo", "flute", "sax")
    )
    if wants_lead and "melody" not in types and "lead" not in types:
        types.append("melody")

    # Genre default instrument table when plan has no tracks
    genre_defaults: dict[str, dict[str, tuple[str, str]]] = {
        "lofi": {
            "drums": ("Vinyl Kit", "vinylKit"),
            "bass": ("Lo-fi Sub", "lofiSubBass"),
            "chords": ("Rhodes", "rhodes"),
            "pads": ("Warm Pad", "warmPad"),
            "melody": ("Soft Lead", "softLead"),
        },
        "hiphop": {
            "drums": ("Boom Bap Kit", "boomBapKit"),
            "bass": ("808 Bass", "808Bass"),
            "chords": ("Hip-Hop Keys", "hiphopKeys"),
            "pads": ("Dark Trap Pad", "darkTrapPad"),
            "melody": ("Trap Lead", "trapLead"),
        },
        "edm": {
            "drums": ("House Kit", "houseKit"),
            "bass": ("Saw Bass", "sawBass"),
            "chords": ("Supersaw", "supersawLead"),
            "pads": ("Sidechain Pad", "sidechainPad"),
            "melody": ("Plucky Lead", "pluckyLead"),
        },
        "jazz": {
            "drums": ("Jazz Brush Kit", "jazzBrushKit"),
            "bass": ("Upright Bass", "uprightBass"),
            "chords": ("Jazz Piano", "jazzPiano"),
            "pads": ("Warm Pad", "warmPad"),
            "melody": ("Saxophone", "saxophone"),
        },
        "rock": {
            "drums": ("Rock Kit", "rockKit"),
            "bass": ("Electric Bass", "bass_finger"),
            "chords": ("Electric Guitar", "guitar_electric"),
            "pads": ("Warm Pad", "warmPad"),
            "melody": ("Lead Guitar", "leadElectricGuitar"),
        },
        "cinematic": {
            "drums": ("Cinematic Drums", "cinematicDrums"),
            "bass": ("Upright Bass", "uprightBass"),
            "chords": ("String Ensemble", "stringEnsemble"),
            "pads": ("Dark Pad", "darkPad"),
            "melody": ("Cinematic Brass", "cinematicBrass"),
        },
    }
    gkey = "lofi"
    for k in genre_defaults:
        if k in genre:
            gkey = k
            break
    if "ambient" in genre:
        gkey = "lofi"
    defaults = genre_defaults.get(gkey, genre_defaults["lofi"])

    out: list[tuple[str, str, str, str, int]] = []
    for t in types:
        role, name, instrument, channel = TRACK_TYPE_SPEC[t]
        if t in defaults:
            name, instrument = defaults[t]
        out.append((t, role, name, instrument, channel))
    return out


def _build_regions(
    structure: list[dict[str, Any]] | None,
    bars: int,
    ppq: int = PPQ,
) -> list[dict[str, Any]]:
    ticks_per_bar = ppq * 4
    if not structure:
        return [
            {
                "id": "reg.idea",
                "kind": "other",
                "span": {"startTick": 0, "lengthTicks": bars * ticks_per_bar},
                "name": "idea",
            }
        ]

    # Fit plan structure into the short PFM idea length (preserve order / proportions)
    total_plan_bars = sum(max(1, int(e.get("bars") or 1)) for e in structure)
    regions: list[dict[str, Any]] = []
    cursor = 0
    for i, entry in enumerate(structure):
        sec = str(entry.get("section") or "verse").lower()
        plan_bars = max(1, int(entry.get("bars") or 1))
        # Proportional share of idea bars
        share = max(1, round(bars * plan_bars / max(1, total_plan_bars)))
        if i == len(structure) - 1:
            share = max(1, bars - cursor)
        if cursor >= bars:
            break
        share = min(share, bars - cursor)
        kind = SECTION_KIND_MAP.get(sec, "other")
        start = cursor * ticks_per_bar
        length = share * ticks_per_bar
        regions.append(
            {
                "id": f"reg.{sec}.{i}",
                "kind": kind,
                "span": {"startTick": start, "lengthTicks": length},
                "name": sec,
            }
        )
        cursor += share
    if not regions:
        return _build_regions(None, bars, ppq)
    # Ensure full coverage
    last = regions[-1]
    end = last["span"]["startTick"] + last["span"]["lengthTicks"]
    target = bars * ticks_per_bar
    if end < target:
        last["span"]["lengthTicks"] += target - end
    return regions


def _region_for_tick(
    regions: list[dict[str, Any]], tick: int
) -> dict[str, Any] | None:
    for reg in regions:
        span = reg["span"]
        start = int(span["startTick"])
        end = start + int(span["lengthTicks"])
        if start <= tick < end:
            return reg
    return regions[-1] if regions else None


def _split_notes_into_clips(
    notes: list[dict[str, Any]],
    *,
    track_id: str,
    track_name: str,
    regions: list[dict[str, Any]],
    length_ticks: int,
    ppq: int = PPQ,
    clip_index_base: int = 0,
) -> list[dict[str, Any]]:
    """
    Split a note stream into discrete clips at silence gaps / region boundaries.
    Insert empty clips for silence so the model/data see track exits & entrances.
    """
    if not notes:
        return [
            {
                "id": f"clp.{track_id}.empty",
                "trackId": track_id,
                "startTick": 0,
                "lengthTicks": length_ticks,
                "kind": "empty",
                "name": f"{track_name} (silent)",
                "content": {"kind": "empty"},
                "regionId": regions[0]["id"] if regions else None,
            }
        ]

    sorted_notes = sorted(notes, key=lambda n: int(n["startTick"]))
    gap_threshold = ppq * 2  # half-bar silence → new clip
    groups: list[list[dict[str, Any]]] = []
    current: list[dict[str, Any]] = [sorted_notes[0]]
    for note in sorted_notes[1:]:
        prev = current[-1]
        prev_end = int(prev["startTick"]) + int(prev["durationTicks"])
        start = int(note["startTick"])
        # Also break when crossing region boundary
        prev_reg = _region_for_tick(regions, int(prev["startTick"]))
        note_reg = _region_for_tick(regions, start)
        cross_region = (
            prev_reg is not None
            and note_reg is not None
            and prev_reg["id"] != note_reg["id"]
        )
        if start - prev_end >= gap_threshold or cross_region:
            groups.append(current)
            current = [note]
        else:
            current.append(note)
    groups.append(current)

    clips: list[dict[str, Any]] = []
    cursor = 0
    for gi, group in enumerate(groups):
        abs_start = min(int(n["startTick"]) for n in group)
        abs_end = max(
            int(n["startTick"]) + int(n["durationTicks"]) for n in group
        )
        # Pad clip to bar grid lightly
        clip_start = abs_start
        clip_end = min(length_ticks, max(abs_end, abs_start + ppq))

        if clip_start > cursor:
            # Explicit silence / track exit before entrance
            gap_reg = _region_for_tick(regions, cursor)
            clips.append(
                {
                    "id": f"clp.{track_id}.gap.{gi}",
                    "trackId": track_id,
                    "startTick": cursor,
                    "lengthTicks": clip_start - cursor,
                    "kind": "empty",
                    "name": f"{track_name} silence",
                    "content": {"kind": "empty"},
                    **({"regionId": gap_reg["id"]} if gap_reg else {}),
                }
            )

        rel_notes = []
        for ni, n in enumerate(group):
            rel = dict(n)
            rel["startTick"] = int(n["startTick"]) - clip_start
            rel["id"] = f"{n['id']}.r"
            rel_notes.append(rel)

        reg = _region_for_tick(regions, clip_start)
        clips.append(
            {
                "id": f"clp.{track_id}.{clip_index_base + gi}",
                "trackId": track_id,
                "startTick": clip_start,
                "lengthTicks": max(1, clip_end - clip_start),
                "kind": "midi",
                "name": track_name if gi == 0 else f"{track_name} {gi + 1}",
                "content": {"kind": "midi", "notes": rel_notes},
                **({"regionId": reg["id"]} if reg else {}),
            }
        )
        cursor = clip_end

    if cursor < length_ticks:
        gap_reg = _region_for_tick(regions, cursor)
        clips.append(
            {
                "id": f"clp.{track_id}.tail",
                "trackId": track_id,
                "startTick": cursor,
                "lengthTicks": length_ticks - cursor,
                "kind": "empty",
                "name": f"{track_name} exit",
                "content": {"kind": "empty"},
                **({"regionId": gap_reg["id"]} if gap_reg else {}),
            }
        )

    return clips


def assemble_corpus_document(
    request: StructuredGenerationRequest,
    *,
    type_ids: list[int] | None = None,
    model_pitches: list[int] | None = None,
    document_id: str | None = None,
    production_plan: dict[str, Any] | None = None,
    melody_type_ids: list[int] | None = None,
    bass_type_ids: list[int] | None = None,
    arrangement_seed: int | None = None,
    tes1_steps: list[list[int]] | None = None,
) -> dict[str, Any]:
    """
    Detokenize / assemble a canonical CorpusDocument (JSON-serializable).

    Melody/lead: TES-1 notes, else densified model events, else template.
    Bass/chords: TES-1 notes when present; else densified bass / chord recipes.
    Drums/pads/FX: plan-faithful recipes (Tansen v1 does not generate drums).
    """
    from generation.arrangement_recipes import (
        bass_notes_from_chords,
        chord_notes_from_plan,
        compute_ownership,
        drum_groove,
        filter_notes_by_mask,
        pad_notes_sectioned,
        reinforce_motif_echo,
        section_presence_mask,
    )
    from generation.melody_decode import resolve_model_melody

    pitches = extract_pitches_from_type_ids(type_ids or [])
    if not pitches and model_pitches:
        pitches = list(model_pitches)

    bars = request.bars
    bpm = request.resolved_tempo()
    root = _key_root_pc(request.key)
    minor = _is_minor(request.key)
    degrees = _scale_degrees(root, minor)
    length_ticks = bars * PPQ * 4
    seed = int(arrangement_seed) if arrangement_seed is not None else 0
    drum_variant = seed % 3
    chord_variant = (seed // 3) % 3
    pad_variant = (seed // 9) % 3
    doc_id = document_id or _stable_id(
        "doc.pfm",
        request.genre,
        request.mood,
        str(bars),
        str(round(bpm)),
        request.prompt or "",
    )

    structure = None
    if production_plan and isinstance(production_plan.get("structure"), list):
        structure = production_plan["structure"]

    regions = _build_regions(structure, bars, PPQ)
    track_specs = _resolve_track_specs(request, production_plan)

    wants_melody = any(t[0] in ("melody", "lead") for t in track_specs)
    melody_source: str = "absent"
    melody_fallback_reason: str | None = None
    model_melody_notes: list[dict[str, Any]] | None = None
    phrase_metrics: dict[str, Any] | None = None
    phrase_form: dict[str, Any] | None = None
    bass_from_model = False
    model_bass_notes: list[dict[str, Any]] | None = None
    chords_from_model = False
    model_chord_notes: list[dict[str, Any]] | None = None
    drums_source = "recipe"
    generation_source = "hybrid"

    if tes1_steps:
        from generation.tes1 import notes_by_role, validate_tes1_steps

        ok, tes_err = validate_tes1_steps(tes1_steps)
        if not ok:
            tes1_steps = None
            melody_fallback_reason = tes_err
        else:
            by_role = notes_by_role(tes1_steps)
            if by_role.get("melody"):
                melody_source = "model_generated"
                generation_source = "tansen"
                model_melody_notes = [
                    n.to_corpus_note(f"nte.melody.tes1.{i}", channel=0)
                    for i, n in enumerate(by_role["melody"])
                ]
            if by_role.get("bass"):
                bass_from_model = True
                model_bass_notes = [
                    {
                        "id": f"nte.bass.tes1.{i}",
                        "startTick": n.start_tick,
                        "durationTicks": n.duration_ticks,
                        "pitch": 28 + (n.pitch % 24),
                        "velocity": n.velocity,
                        "channel": 1,
                    }
                    for i, n in enumerate(by_role["bass"])
                ]
            if by_role.get("chords"):
                chords_from_model = True
                model_chord_notes = [
                    n.to_corpus_note(f"nte.chords.tes1.{i}", channel=2)
                    for i, n in enumerate(by_role["chords"])
                ]

    if wants_melody and model_melody_notes is None:
        from generation.phrase_intelligence import (
            compose_phrased_melody,
            evaluate_melody_phrases,
            metrics_to_dict,
        )

        decode_ids = melody_type_ids if melody_type_ids else type_ids
        decoded = resolve_model_melody(
            decode_ids,
            bars=bars,
            length_ticks=length_ticks,
        )
        phrase_bars = 2
        if production_plan:
            expressive = production_plan.get("expressive") or {}
            if isinstance(expressive, dict) and expressive.get("phraseLengthBars") in (
                2,
                4,
            ):
                phrase_bars = int(expressive["phraseLengthBars"])

        if decoded.valid and decoded.notes:
            melody_source = "model_generated"
            use_notes = reinforce_motif_echo(list(decoded.notes), bars=bars)
            # Section mask for lead (thin intro)
            lead_mask = section_presence_mask(
                regions, bars=bars, track_type="melody", energy=request.energy
            )
            use_notes = [
                n
                for n in use_notes
                if 0 <= (n.start_tick // (PPQ * 4)) < bars
                and lead_mask[n.start_tick // (PPQ * 4)]
            ] or use_notes
            model_melody_notes = [
                n.to_corpus_note(f"nte.melody.model.{i}", channel=0)
                for i, n in enumerate(use_notes)
            ]
            phrase_metrics = metrics_to_dict(
                evaluate_melody_phrases(use_notes, bars=bars)
            )
            phrase_form = {
                "form": ["model_raw"],
                "motifSource": "decoded_events",
                "composition": "disabled",
                "motifEcho": True,
                "reason": "melody_ownership_sprint3",
            }
        else:
            melody_source = "fallback_template"
            melody_fallback_reason = decoded.reason or "decode_failed"
            # Explicit degraded mode — still phrase-shape template so UI isn't empty
            raw = _lead_notes(bars, pitches, degrees, request.energy)
            from generation.melody_decode import MelodyNote as _MN

            raw_mn = [
                _MN(
                    pitch=int(n["pitch"]),
                    velocity=int(n["velocity"]),
                    start_tick=int(n["startTick"]),
                    duration_ticks=int(n["durationTicks"]),
                )
                for n in raw
            ]
            phrased, phrases, form_meta = compose_phrased_melody(
                raw_mn,
                bars=bars,
                phrase_length_bars=phrase_bars,
            )
            use_notes = phrased if phrased else raw_mn
            model_melody_notes = [
                n.to_corpus_note(f"nte.melody.fb.{i}", channel=0)
                for i, n in enumerate(use_notes)
            ]
            phrase_metrics = metrics_to_dict(
                evaluate_melody_phrases(use_notes, bars=bars, phrases=phrases or None)
            )
            phrase_form = {
                **(form_meta or {}),
                "degradedMode": True,
                "composition": "fallback_template",
            }

    # Phase 3 bass from densified events
    if bass_type_ids:
        bass_decoded = resolve_model_melody(
            bass_type_ids, bars=bars, length_ticks=length_ticks
        )
        if bass_decoded.valid and bass_decoded.notes:
            bass_from_model = True
            model_bass_notes = []
            for i, n in enumerate(bass_decoded.notes):
                # Fold into bass register
                pitch = 28 + (n.pitch % 24)
                model_bass_notes.append(
                    {
                        "id": f"nte.bass.model.{i}",
                        "startTick": n.start_tick,
                        "durationTicks": n.duration_ticks,
                        "pitch": pitch,
                        "velocity": n.velocity,
                        "channel": 1,
                    }
                )

    def _active_in_for(track_type: str) -> list[str] | None:
        if not production_plan:
            return None
        for item in production_plan.get("tracks") or []:
            if not isinstance(item, dict):
                continue
            t = str(item.get("type") or "").lower()
            if t == track_type or (track_type in ("lead", "melody") and t in ("lead", "melody")):
                raw = item.get("activeIn")
                if isinstance(raw, list) and raw:
                    return [str(x) for x in raw]
        return None

    def _mask(track_type: str) -> list[bool]:
        return section_presence_mask(
            regions,
            bars=bars,
            track_type=track_type,
            energy=request.energy,
            active_in=_active_in_for(track_type),
        )

    def _build_drums() -> list[dict[str, Any]]:
        raw = drum_groove(
            bars,
            request.energy,
            genre=request.genre,
            production_plan=production_plan,
            variant=drum_variant,
        )
        return filter_notes_by_mask(raw, _mask("drums"))

    def _build_bass() -> list[dict[str, Any]]:
        if model_bass_notes is not None:
            return filter_notes_by_mask(model_bass_notes, _mask("bass"))
        raw = bass_notes_from_chords(
            bars,
            root,
            minor=minor,
            energy=request.energy,
            production_plan=production_plan,
            model_pitches=pitches or None,
        )
        return filter_notes_by_mask(raw, _mask("bass"))

    def _build_chords() -> list[dict[str, Any]]:
        if model_chord_notes is not None:
            return filter_notes_by_mask(model_chord_notes, _mask("chords"))
        raw = chord_notes_from_plan(
            bars,
            root,
            minor=minor,
            energy=request.energy,
            production_plan=production_plan,
            variant=chord_variant,
        )
        return filter_notes_by_mask(raw, _mask("chords"))

    def _build_guitar() -> list[dict[str, Any]]:
        raw = chord_notes_from_plan(
            bars,
            root,
            minor=minor,
            energy=request.energy,
            production_plan=production_plan,
            variant=chord_variant + 2,
        )
        return filter_notes_by_mask(raw, _mask("guitar"))

    def _build_pads() -> list[dict[str, Any]]:
        return pad_notes_sectioned(
            bars, root, degrees, request.energy, _mask("pads"), variant=pad_variant, regions=regions
        )

    def _build_fx() -> list[dict[str, Any]]:
        raw = _fx_notes(bars, request.energy)
        return filter_notes_by_mask(raw, _mask("fx"))

    note_builders = {
        "drums": _build_drums,
        "bass": _build_bass,
        "chords": _build_chords,
        "guitar": _build_guitar,
        "pads": _build_pads,
        "fx": _build_fx,
    }

    tracks: list[dict[str, Any]] = []
    clips: list[dict[str, Any]] = []
    for order, (track_type, role, name, instrument, channel) in enumerate(track_specs):
        if track_type in ("melody", "lead"):
            if model_melody_notes is not None:
                notes = model_melody_notes
            else:
                notes = _lead_notes(bars, pitches, degrees, request.energy)
                melody_source = "fallback_template"
                melody_fallback_reason = melody_fallback_reason or "no_melody_notes"
            notes = filter_notes_by_mask(notes, _mask(track_type))
        else:
            builder = note_builders.get(track_type)
            if builder is None:
                continue
            notes = builder()
        if not notes:
            continue
        tid = f"trk.{order}"
        tracks.append(
            {
                "id": tid,
                "name": name,
                "role": role,
                "instrumentId": instrument,
                "order": order,
            }
        )
        track_clips = _split_notes_into_clips(
            notes,
            track_id=tid,
            track_name=name,
            regions=regions,
            length_ticks=length_ticks,
        )
        clips.extend(track_clips)

    harmony_spans: list[dict[str, Any]] = []
    if request.key:
        progression = []
        if production_plan:
            harm = production_plan.get("harmony") or {}
            if isinstance(harm, dict) and isinstance(harm.get("progression"), list):
                progression = [str(x) for x in harm["progression"]]
        # One span per bar when progression exists (heard harmony rhythm)
        if progression:
            tpb = PPQ * 4
            for bar in range(bars):
                label = progression[bar % len(progression)]
                harmony_spans.append(
                    {
                        "id": f"hrm.{bar}",
                        "span": {"startTick": bar * tpb, "lengthTicks": tpb},
                        "root": root,
                        "romanOrFunction": label,
                        "scaleId": "scale.natural_minor" if minor else "scale.major",
                    }
                )
        else:
            for i, reg in enumerate(regions):
                harmony_spans.append(
                    {
                        "id": f"hrm.{i}",
                        "span": {
                            "startTick": reg["span"]["startTick"],
                            "lengthTicks": reg["span"]["lengthTicks"],
                        },
                        "root": root,
                        "romanOrFunction": f"{request.key}",
                        "scaleId": "scale.natural_minor" if minor else "scale.major",
                    }
                )

    ownership = compute_ownership(
        melody_source=melody_source,
        track_types=[t[0] for t in track_specs],
        bass_from_model=bass_from_model,
    )

    # Simple volume automation from section masks (mute-thin bars → -12dB)
    automation: list[dict[str, Any]] = []
    for order, (track_type, role, name, instrument, channel) in enumerate(track_specs):
        if track_type in ("melody", "lead"):
            continue
        mask = section_presence_mask(
            regions,
            bars=bars,
            track_type=track_type,
            energy=request.energy,
            active_in=_active_in_for(track_type),
        )
        points = []
        for b, on in enumerate(mask):
            points.append(
                {
                    "tick": b * PPQ * 4,
                    "value": 1.0 if on else 0.15,
                }
            )
        if any(not m for m in mask):
            automation.append(
                {
                    "id": f"auto.vol.{order}",
                    "trackId": f"trk.{order}",
                    "target": "volume",
                    "points": points,
                }
            )

    return {
        "schema": {
            "corpusSchemaVersion": "1.0.0",
            "knowledgeSchemaVersion": "2.0.0",
        },
        "id": doc_id,
        "metadata": {
            "title": request.resolved_title(),
            "description": request.prompt
            or f"{request.genre} / {request.mood} idea ({bars} bars)",
            "genreIds": [_genre_id(request.genre)],
            "moodIds": [_mood_id(request.mood)],
            "tags": [
                "project_foundation_v1",
                "arrangement_aware",
                "melody_phase1",
                "melody_ownership",
                "keepable_arrangement",
                "editable",
                "no_audio",
                "no_lyrics",
                request.genre.lower(),
                f"bars:{bars}",
                f"melody:{melody_source}",
                f"ownership:{ownership['overallPct']}",
            ],
        },
        "provenance": {
            "source": "model.project_foundation_v1",
            "sourceItemId": doc_id,
            "license": {"spdxOrLabel": "generated"},
            "attribution": {"name": "Melodex Project Foundation Model"},
            "transformHistory": [
                {
                    "step": "generate.project_foundation_arrangement",
                    "params": {
                        "genre": request.genre,
                        "mood": request.mood,
                        "energy": request.energy,
                        "bars": bars,
                        "tempo_bpm": bpm,
                        "type_id_count": len(type_ids or []),
                        "track_types": [t[0] for t in track_specs],
                        "region_count": len(regions),
                        "melodySource": melody_source,
                        "melodyFallbackReason": melody_fallback_reason,
                        "phraseForm": (phrase_form or {}).get("form"),
                        "melodyComposition": (phrase_form or {}).get("composition"),
                        "bassFromModel": bass_from_model,
                        "ownershipPct": ownership["overallPct"],
                    },
                }
            ],
        },
        "timeline": {
            "ppq": PPQ,
            "defaultBpm": bpm,
            "tempoSpans": [{"startTick": 0, "bpm": bpm}],
            "meterSpans": [
                {
                    "startTick": 0,
                    "timeSignatureId": "time_signature.4_4",
                    "numerator": 4,
                    "denominator": 4,
                }
            ],
            "regions": regions,
            "lengthTicks": length_ticks,
        },
        "tracks": tracks,
        "clips": clips,
        "harmony": {"spans": harmony_spans},
        "automation": automation,
        "relationships": [],
        "extensions": {
            "projectFoundation": {
                "version": "1",
                "bars": bars,
                "generatedTypeIds": type_ids or [],
                "melodyTypeIds": melody_type_ids or [],
                "bassTypeIds": bass_type_ids or [],
                "melodySource": melody_source,
                "melodyFallbackReason": melody_fallback_reason,
                "ownership": ownership,
                "bassFromModel": bass_from_model,
                "chordsFromModel": chords_from_model,
                "drumsSource": drums_source,
                "generationSource": generation_source,
                "tes1": tes1_steps is not None,
                "productionPlan": {
                    "schemaVersion": (production_plan or {}).get("schemaVersion"),
                    "genre": request.genre,
                    "mood": request.mood,
                    "tempoBpm": bpm,
                    "key": request.key,
                    "bars": bars,
                    "structure": structure,
                    "harmony": (production_plan or {}).get("harmony"),
                } if production_plan else {
                    "genre": request.genre,
                    "mood": request.mood,
                    "tempoBpm": bpm,
                    "key": request.key,
                    "bars": bars,
                },
                "phraseIntelligence": {
                    "version": 1,
                    "metrics": phrase_metrics,
                    "form": phrase_form,
                },
                "arrangement": {
                    "regionCount": len(regions),
                    "clipCount": len(clips),
                    "preservesClipBoundaries": True,
                    "preservesTrackSilence": True,
                    "sectionMasks": True,
                },
                "notes": [
                    "Editable multi-track CorpusDocument — no rendered audio.",
                    "Model owns melody (and bass when densified events decode).",
                    "Drums/chords/pads use plan-faithful recipes + section masks.",
                ],
            }
        },
    }


def encode_arrangement_type_ids(document: dict[str, Any]) -> list[int]:
    """
    Arrangement-preserving compact typeId stream for training/smoke.

    Emits SECTION / TRACK / CLIP / TRACK_SILENCE / PHRASE_* / PITCH / VELOCITY
    instead of flattening all notes into a continuous pitch list.
    """
    from generation.melody_decode import MelodyNote
    from generation.phrase_intelligence import (
        PHRASE_END_ID,
        PHRASE_START_ID,
        extract_phrases_from_notes,
    )

    # Mirror Melodex tokenizer type ids (subset)
    PROJECT_START, PROJECT_END, EOS = 10, 11, 1
    TIMELINE_START, TIMELINE_END = 30, 31
    SECTION_START, SECTION_END = 43, 44
    TRACK_START, TRACK_END = 50, 51
    CLIP_START, CLIP_END = 60, 61
    TRACK_SILENCE = 67
    SPAN_START, SPAN_LEN = 98, 99

    ids: list[int] = [PROJECT_START, TIMELINE_START]
    timeline = document.get("timeline") or {}
    regions = timeline.get("regions") or []
    for _reg in regions:
        ids.extend([SECTION_START, SECTION_END])
    ids.append(TIMELINE_END)

    for _track in document.get("tracks") or []:
        ids.extend([TRACK_START, TRACK_END])

    clips = sorted(
        document.get("clips") or [],
        key=lambda c: (str(c.get("trackId")), int(c.get("startTick") or 0)),
    )
    last_end: dict[str, int] = {}
    for clip in clips:
        tid = str(clip.get("trackId"))
        start = int(clip.get("startTick") or 0)
        length = int(clip.get("lengthTicks") or 1)
        prev = last_end.get(tid)
        if prev is not None and start - prev >= PPQ * 2:
            ids.extend([TRACK_SILENCE, SPAN_START, SPAN_LEN])
        ids.append(CLIP_START)
        content = clip.get("content") or {}
        if content.get("kind") == "midi":
            raw_notes = [
                MelodyNote(
                    pitch=int(note["pitch"]),
                    velocity=int(note.get("velocity", 80)),
                    start_tick=int(note.get("startTick") or 0),
                    duration_ticks=max(1, int(note.get("durationTicks") or 1)),
                )
                for note in content.get("notes") or []
            ]
            phrases = extract_phrases_from_notes(raw_notes, min_notes=2)
            if phrases:
                for phrase in phrases:
                    ids.append(PHRASE_START_ID)
                    for note in phrase.notes:
                        pitch = int(note.pitch)
                        ids.append(PITCH_TYPE_START + max(0, min(127, pitch)))
                        vel = int(note.velocity)
                        ids.append(VELOCITY_TYPE_START + max(0, min(127, vel)))
                    ids.append(PHRASE_END_ID)
            else:
                for note in raw_notes:
                    pitch = int(note.pitch)
                    ids.append(PITCH_TYPE_START + max(0, min(127, pitch)))
                    vel = int(note.velocity)
                    ids.append(VELOCITY_TYPE_START + max(0, min(127, vel)))
        elif content.get("kind") == "empty":
            ids.append(TRACK_SILENCE)
        ids.append(CLIP_END)
        last_end[tid] = start + length

    ids.extend([PROJECT_END, EOS])
    return ids


def encode_minimal_type_ids(document: dict[str, Any]) -> list[int]:
    """Backward-compatible alias — now arrangement-preserving. """
    return encode_arrangement_type_ids(document)
