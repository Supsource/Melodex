"""Decoded TES-1 / CorpusDocument musical metrics (not NaN placeholders)."""

from __future__ import annotations

from collections import Counter
from typing import Any

from generation.tes1 import notes_by_role


def pitch_class_histogram(notes: list[dict[str, Any]]) -> dict[int, int]:
    c: Counter[int] = Counter()
    for n in notes:
        c[int(n.get("pitch") or 0) % 12] += 1
    return {int(k): int(v) for k, v in c.items()}


def scale_adherence(notes: list[dict[str, Any]], *, pcs: set[int]) -> float:
    if not notes or not pcs:
        return float("nan")
    ok = sum(1 for n in notes if (int(n.get("pitch") or 0) % 12) in pcs)
    return ok / len(notes)


def note_density_per_bar(notes: list[dict[str, Any]], *, bars: int, ppq: int = 480) -> float:
    if bars <= 0:
        return 0.0
    return len(notes) / float(bars)


def unique_pitch_ngrams(notes: list[dict[str, Any]], n: int = 4) -> int:
    pitches = [int(x.get("pitch") or 0) for x in notes]
    if len(pitches) < n:
        return len(set(pitches))
    grams = {tuple(pitches[i : i + n]) for i in range(len(pitches) - n + 1)}
    return len(grams)


def tes1_role_metrics(steps: list[list[int]]) -> dict[str, Any]:
    by_role = notes_by_role(steps)
    out: dict[str, Any] = {}
    for role, notes in by_role.items():
        raw = [
            {
                "pitch": n.pitch,
                "startTick": n.start_tick,
                "durationTicks": n.duration_ticks,
                "velocity": n.velocity,
            }
            for n in notes
        ]
        out[role] = {
            "noteCount": len(notes),
            "pitchClassHist": pitch_class_histogram(raw),
            "uniquePitch4grams": unique_pitch_ngrams(raw),
        }
    return out


def document_music_metrics(document: dict[str, Any]) -> dict[str, Any]:
    notes: list[dict[str, Any]] = []
    for clip in document.get("clips") or []:
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        notes.extend(content.get("notes") or [])
    timeline = document.get("timeline") or {}
    ppq = int(timeline.get("ppq") or 480)
    length = int(timeline.get("lengthTicks") or 0)
    bars = max(1, length // (ppq * 4)) if length else 8
    velocities = [int(n.get("velocity") or 0) for n in notes]
    vel_std = 0.0
    if len(velocities) > 1:
        mean = sum(velocities) / len(velocities)
        vel_std = (sum((v - mean) ** 2 for v in velocities) / len(velocities)) ** 0.5
    return {
        "noteCount": len(notes),
        "pitchClassHist": pitch_class_histogram(notes),
        "densityPerBar": note_density_per_bar(notes, bars=bars, ppq=ppq),
        "uniquePitch4grams": unique_pitch_ngrams(notes),
        "velocityStd": vel_std,
        "trackCount": len(document.get("tracks") or []),
    }


__all__ = [
    "document_music_metrics",
    "note_density_per_bar",
    "pitch_class_histogram",
    "scale_adherence",
    "tes1_role_metrics",
    "unique_pitch_ngrams",
]
