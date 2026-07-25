"""Arrangement quality metrics for Producer Brain offline evaluation."""

from __future__ import annotations

from collections import Counter
from typing import Any


def _ppq(document: dict[str, Any]) -> int:
    return int((document.get("timeline") or {}).get("ppq") or 480)


def _ticks_per_bar(document: dict[str, Any]) -> int:
    return _ppq(document) * 4


def _length_ticks(document: dict[str, Any]) -> int:
    timeline = document.get("timeline") or {}
    if timeline.get("lengthTicks"):
        return int(timeline["lengthTicks"])
    clips = document.get("clips") or []
    if not clips:
        return _ticks_per_bar(document)
    return max(int(c.get("startTick") or 0) + int(c.get("lengthTicks") or 0) for c in clips)


def _notes(document: dict[str, Any]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for clip in document.get("clips") or []:
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        base = int(clip.get("startTick") or 0)
        for n in content.get("notes") or []:
            out.append(
                {
                    **n,
                    "absStart": base + int(n.get("startTick") or 0),
                    "trackId": clip.get("trackId"),
                }
            )
    return out


def score_arrangement(document: dict[str, Any]) -> dict[str, Any]:
    """Return benchmark metrics for a generated CorpusDocument."""
    tpb = _ticks_per_bar(document)
    length = _length_ticks(document)
    bars = max(1, (length + tpb - 1) // tpb)
    tracks = document.get("tracks") or []
    clips = document.get("clips") or []
    notes = _notes(document)
    regions = (document.get("timeline") or {}).get("regions") or []

    active_bars_per_track: dict[str, set[int]] = {str(t.get("id")): set() for t in tracks}
    velocities: list[int] = []
    pitches: list[int] = []
    for n in notes:
        tid = str(n.get("trackId"))
        if tid in active_bars_per_track:
            bar = int(n["absStart"]) // tpb + 1
            active_bars_per_track[tid].add(bar)
        velocities.append(int(n.get("velocity") or 80))
        pitches.append(int(n.get("pitch") or 60))

    multi_clip = 0
    silence_tracks = 0
    for t in tracks:
        tid = str(t.get("id"))
        tclips = [c for c in clips if str(c.get("trackId")) == tid]
        if len(tclips) > 1:
            multi_clip += 1
        if any((c.get("content") or {}).get("kind") == "empty" for c in tclips):
            silence_tracks += 1

    region_linked = sum(1 for c in clips if c.get("regionId"))
    region_ratio = region_linked / max(1, len(clips))

    arrangement_score = min(
        100,
        round(
            20
            + multi_clip * 12
            + silence_tracks * 10
            + min(20, len(regions) * 6)
            + region_ratio * 15
        ),
    )

    # Motif reuse via pitch 4-grams
    grams: Counter[str] = Counter()
    if len(pitches) >= 4:
        for i in range(len(pitches) - 3):
            grams[",".join(str(p) for p in pitches[i : i + 4])] += 1
    motif_count = sum(1 for c in grams.values() if c >= 2)
    motif_reuse = sum(c - 1 for c in grams.values() if c >= 2)
    unique_pcs = len({p % 12 for p in pitches}) if pitches else 0
    repetition_score = min(100, round(35 + min(40, motif_reuse * 4) + unique_pcs / 12 * 25))

    transition_score = min(
        100,
        round(25 + min(35, len(regions) * 8) + region_ratio * 25 + (15 if silence_tracks else 0)),
    )

    harmony = (document.get("harmony") or {}).get("spans") or []
    covered = sum(int((h.get("span") or {}).get("lengthTicks") or 0) for h in harmony)
    cover_ratio = min(1.0, covered / max(1, length))
    harmony_consistency = min(
        100, round(cover_ratio * 55 + min(25, len(harmony) * 8) + 20)
    )

    vel_var = 0.0
    if len(velocities) > 1:
        mean = sum(velocities) / len(velocities)
        vel_var = sum((v - mean) ** 2 for v in velocities) / (len(velocities) - 1)

    active_report = []
    for t in tracks:
        tid = str(t.get("id"))
        active = sorted(active_bars_per_track.get(tid, set()))
        active_report.append(
            {
                "trackId": tid,
                "trackName": t.get("name"),
                "role": t.get("role"),
                "activeBarCount": len(active),
                "activeBars": active,
            }
        )

    return {
        "trackCount": len(tracks),
        "clipCount": len(clips),
        "noteCount": len(notes),
        "barCount": bars,
        "activeBarsPerTrack": active_report,
        "arrangementScore": arrangement_score,
        "repetitionScore": repetition_score,
        "motifReuse": motif_reuse,
        "motifCount": motif_count,
        "transitionScore": transition_score,
        "harmonyConsistency": harmony_consistency,
        "noteDensity": round(len(notes) / max(1, bars * max(1, len(tracks))), 2),
        "velocityVariance": round(vel_var, 2),
        "harmonySummary": " → ".join(
            str(h.get("romanOrFunction") or h.get("root") or "?") for h in harmony[:8]
        )
        or "none",
        "regionCount": len(regions),
        "warnings": _warnings(document, multi_clip, regions),
    }


def _warnings(
    document: dict[str, Any], multi_clip: int, regions: list[Any]
) -> list[str]:
    warnings: list[str] = []
    tracks = document.get("tracks") or []
    clips = document.get("clips") or []
    if multi_clip == 0 and len(clips) == len(tracks):
        warnings.append("flattened_clips")
    if len(regions) <= 1:
        warnings.append("weak_section_structure")
    if not any(
        (c.get("content") or {}).get("kind") == "midi" for c in clips
    ):
        warnings.append("no_midi_notes")
    return warnings
