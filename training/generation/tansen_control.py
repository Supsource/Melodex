"""Tansen v1 ProductionPlan → 32-d control + discrete ids.

Layout (spec §8):
  [0] energy
  [1] tempo/200
  [2] bars/64
  [3] noteDensity
  [4] chordToneBias
  [5] repetitionVsVariation
  [6] phraseLengthBars/4
  [7] voicingMotion packed 0–1
  [8:16] genre residual
  [16:24] mood residual
  [24:32] key + style residual

Learned genre/mood/key tables live on TansenV1; this module only produces
the dense vector + bucket ids.
"""

from __future__ import annotations

from typing import Any

from generation.structured_request import CONTROL_DIM
from generation.tes1 import MAX_BARS

GENRE_BUCKETS = (
    "lofi",
    "house",
    "electronic",
    "pop",
    "rock",
    "jazz",
    "hiphop",
    "cinematic",
    "ambient",
    "world",
    "other",
)
MOOD_BUCKETS = (
    "chill",
    "energetic",
    "dark",
    "happy",
    "emotional",
    "focused",
    "groovy",
    "other",
)
# 12 pitch classes × 2 modes
KEY_BUCKET_COUNT = 24
VOICING_MAP = {"smooth": 0.0, "open": 0.5, "cluster": 1.0}


def _bucket(text: str, table: tuple[str, ...]) -> int:
    t = (text or "").lower().replace(" ", "").replace("-", "")
    for i, name in enumerate(table):
        if name != "other" and name in t:
            return i
    return len(table) - 1


def _key_id(key: str | None) -> int:
    if not key:
        return 0
    k = key.strip()
    names = {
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
    pc = 0
    for token, val in sorted(names.items(), key=lambda kv: -len(kv[0])):
        if k.upper().startswith(token.upper()) or k.startswith(token):
            pc = val
            break
    minor = "min" in k.lower() or k[:1].islower()
    return pc + (12 if minor else 0)


def _hash_fill(vec: list[float], start: int, n: int, text: str) -> None:
    h = 0
    for ch in text.lower():
        h = (h * 31 + ord(ch)) & 0xFFFFFFFF
    for i in range(n):
        idx = start + i
        if 0 <= idx < CONTROL_DIM:
            vec[idx] = min(1.0, ((h >> (i * 4)) % 16) / 16.0)


def tansen_control_from_plan(plan: dict[str, Any] | None) -> dict[str, Any]:
    plan = plan or {}
    energy = float(plan.get("energy") if plan.get("energy") is not None else 0.7)
    tempo = float(plan.get("tempoBpm") or plan.get("tempo_bpm") or 110.0)
    bars = min(MAX_BARS, max(1, int(plan.get("bars") or 8)))
    density = float(plan.get("noteDensity") if plan.get("noteDensity") is not None else 0.5)
    expressive = plan.get("expressive") if isinstance(plan.get("expressive"), dict) else {}
    chord_bias = float(expressive.get("chordToneBias") or 0.5)
    rep_var = float(expressive.get("repetitionVsVariation") or 0.5)
    phrase = float(expressive.get("phraseLengthBars") or 2) / 4.0
    harmony = plan.get("harmony") if isinstance(plan.get("harmony"), dict) else {}
    voicing = str(harmony.get("voicingMotion") or "")
    voicing_v = VOICING_MAP.get(voicing, 0.25)

    vec = [0.0] * CONTROL_DIM
    vec[0] = max(0.0, min(1.0, energy))
    vec[1] = max(0.0, min(1.5, tempo / 200.0))
    vec[2] = bars / float(MAX_BARS)
    vec[3] = max(0.0, min(1.0, density))
    vec[4] = max(0.0, min(1.0, chord_bias))
    vec[5] = max(0.0, min(1.0, rep_var))
    vec[6] = max(0.0, min(1.0, phrase))
    vec[7] = voicing_v

    genre = str(plan.get("genre") or "electronic")
    mood = str(plan.get("mood") or "energetic")
    key = str(plan.get("key") or "C major")
    _hash_fill(vec, 8, 8, genre)
    _hash_fill(vec, 16, 8, mood)
    style = " ".join(
        str(x)
        for x in (
            plan.get("bassStyle"),
            plan.get("chordStyle"),
            plan.get("harmonicStyle"),
        )
        if x
    )
    _hash_fill(vec, 24, 8, key + "|" + style)

    return {
        "control": vec,
        "genre_id": _bucket(genre, GENRE_BUCKETS),
        "mood_id": _bucket(mood, MOOD_BUCKETS),
        "key_id": _key_id(key),
        "n_genre": len(GENRE_BUCKETS),
        "n_mood": len(MOOD_BUCKETS),
        "n_key": KEY_BUCKET_COUNT,
    }


__all__ = [
    "GENRE_BUCKETS",
    "KEY_BUCKET_COUNT",
    "MOOD_BUCKETS",
    "tansen_control_from_plan",
]
