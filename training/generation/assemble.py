"""Assemble / detokenize Project Foundation Model outputs into CorpusDocument JSON."""

from __future__ import annotations

import hashlib
from typing import Any

from generation.structured_request import StructuredGenerationRequest

PPQ = 480

# Melodex tokenizer densified ranges
PITCH_TYPE_START = 100
VELOCITY_TYPE_START = 228

ROLE_TRACKS: tuple[tuple[str, str, str, int], ...] = (
    # role_id, name, instrument_id, channel
    ("role.drums", "Drums", "instrument.percussion.kit", 9),
    ("role.bass", "Bass", "instrument.bass.electric_finger", 1),
    ("role.harmony", "Chords", "instrument.piano.electric", 2),
    ("role.lead", "Lead", "instrument.synth.lead_square", 0),
    ("role.pad", "Pads", "instrument.synth.pad_new_age", 3),
)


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


def _drum_pattern(bars: int, energy: float, ppq: int = PPQ) -> list[dict[str, Any]]:
    notes: list[dict[str, Any]] = []
    ticks_per_bar = ppq * 4
    step = ppq // 2  # 8ths
    n = 0
    for bar in range(bars):
        base = bar * ticks_per_bar
        for beat in range(4):
            t = base + beat * ppq
            # kick
            notes.append(_note(f"nte.drm.k.{n}", 36, t, ppq // 4, int(90 + 20 * energy), 9))
            n += 1
            # snare on 2 and 4
            if beat in (1, 3):
                notes.append(
                    _note(f"nte.drm.s.{n}", 38, t, ppq // 4, int(85 + 15 * energy), 9)
                )
                n += 1
        # hats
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


def _chord_notes(
    bars: int,
    root: int,
    degrees: list[int],
    energy: float,
    ppq: int = PPQ,
) -> list[dict[str, Any]]:
    # I – V – vi – IV style loop in pitch classes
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


def _is_minor_from_degrees(degrees: list[int]) -> bool:
    # heuristic: minor has flat 3 relative to major from same root — callers pass minor intervals
    return 3 in [(degrees[i] - degrees[0]) % 12 for i in range(len(degrees))]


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
    # optional riser-ish high notes at phrase ends
    notes: list[dict[str, Any]] = []
    for bar in (bars // 2 - 1, bars - 1):
        if bar < 0:
            continue
        start = bar * ppq * 4 + ppq * 2
        notes.append(_note(f"nte.fx.{bar}", 84, start, ppq * 2, 40, 4))
    return notes


def assemble_corpus_document(
    request: StructuredGenerationRequest,
    *,
    type_ids: list[int] | None = None,
    model_pitches: list[int] | None = None,
    document_id: str | None = None,
) -> dict[str, Any]:
    """
    Detokenize / assemble a canonical CorpusDocument (JSON-serializable).

    Prefer pitches extracted from generated typeIds; fall back to model_pitches
    or scale-based defaults. Always returns a valid multi-track editable project
    (4–8 bars). No audio / lyrics / vocals.
    """
    pitches = extract_pitches_from_type_ids(type_ids or [])
    if not pitches and model_pitches:
        pitches = list(model_pitches)

    bars = request.bars
    bpm = request.resolved_tempo()
    root = _key_root_pc(request.key)
    minor = _is_minor(request.key)
    degrees = _scale_degrees(root, minor)
    length_ticks = bars * PPQ * 4
    doc_id = document_id or _stable_id(
        "doc.pfm",
        request.genre,
        request.mood,
        str(bars),
        str(round(bpm)),
        request.prompt or "",
    )

    track_specs = list(ROLE_TRACKS)
    include_fx = request.energy >= 0.55
    if include_fx:
        track_specs = track_specs + [
            ("role.fx", "FX", "instrument.fx.atmosphere", 4)
        ]

    note_builders = {
        "role.drums": lambda: _drum_pattern(bars, request.energy),
        "role.bass": lambda: _bass_notes(bars, pitches, root, degrees, request.energy),
        "role.harmony": lambda: _chord_notes(bars, root, degrees, request.energy),
        "role.lead": lambda: _lead_notes(bars, pitches, degrees, request.energy),
        "role.pad": lambda: _pad_notes(bars, root, degrees, request.energy),
        "role.fx": lambda: _fx_notes(bars, request.energy),
    }

    tracks: list[dict[str, Any]] = []
    clips: list[dict[str, Any]] = []
    for order, (role, name, instrument, channel) in enumerate(track_specs):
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
        notes = note_builders[role]()
        clips.append(
            {
                "id": f"clp.{order}",
                "trackId": tid,
                "startTick": 0,
                "lengthTicks": length_ticks,
                "kind": "midi" if notes else "empty",
                "name": name,
                "content": (
                    {"kind": "midi", "notes": notes}
                    if notes
                    else {"kind": "empty"}
                ),
            }
        )

    harmony_spans: list[dict[str, Any]] = []
    if request.key:
        mode = "minor" if minor else "major"
        # Only emit romanOrFunction / root — keyId may not be in catalog
        harmony_spans.append(
            {
                "id": "hrm.key.0",
                "span": {"startTick": 0, "lengthTicks": length_ticks},
                "root": root,
                "romanOrFunction": f"{request.key}",
                "scaleId": (
                    "scale.natural_minor" if minor else "scale.major"
                ),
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
                "project_foundation_v0",
                "editable",
                "no_audio",
                "no_lyrics",
                request.genre.lower(),
                f"bars:{bars}",
            ],
        },
        "provenance": {
            "source": "model.project_foundation_v0",
            "sourceItemId": doc_id,
            "license": {"spdxOrLabel": "generated"},
            "attribution": {"name": "Melodex Project Foundation Model v0"},
            "transformHistory": [
                {
                    "step": "generate.project_foundation_v0",
                    "params": {
                        "genre": request.genre,
                        "mood": request.mood,
                        "energy": request.energy,
                        "bars": bars,
                        "tempo_bpm": bpm,
                        "type_id_count": len(type_ids or []),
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
            "regions": [
                {
                    "id": "reg.idea",
                    "kind": "other",
                    "span": {"startTick": 0, "lengthTicks": length_ticks},
                    "name": "idea",
                }
            ],
            "lengthTicks": length_ticks,
        },
        "tracks": tracks,
        "clips": clips,
        "harmony": {"spans": harmony_spans},
        "automation": [],
        "relationships": [],
        "extensions": {
            "projectFoundation": {
                "version": "0",
                "bars": bars,
                "generatedTypeIds": type_ids or [],
                "notes": [
                    "Editable multi-track CorpusDocument — no rendered audio.",
                    "Detokenized/assembled from PFM v0 tokens + structured request.",
                ],
            }
        },
    }


def encode_minimal_type_ids(document: dict[str, Any]) -> list[int]:
    """
    Emit a compact typeId stream for training/smoke (not full Melodex tokenizer).
    PROJECT_START, pitches from notes, PROJECT_END, EOS.
    """
    ids = [10]  # PROJECT_START
    for clip in document.get("clips", []):
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        for note in content.get("notes", []):
            pitch = int(note["pitch"])
            ids.append(PITCH_TYPE_START + max(0, min(127, pitch)))
            vel = int(note.get("velocity", 80))
            ids.append(VELOCITY_TYPE_START + max(0, min(127, vel)))
    ids.extend([11, 1])  # PROJECT_END (approx), EOS — PROJECT_END may differ in real vocab
    return ids
