"""
Musical Failure Analyzer — read-only metrics over CorpusDocuments.

Does not generate or modify music. Designed for batch comparison of hundreds
of generated projects to surface recurring failure patterns.
"""

from __future__ import annotations

import csv
import json
import math
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Iterator

from generation.melody_decode import MelodyNote, PPQ
from generation.phrase_intelligence import (
    evaluate_melody_phrases,
    extract_phrases_from_corpus_document,
    extract_phrases_from_notes,
    motif_signature,
)

TICKS_PER_BAR = PPQ * 4
SIXTEENTH = PPQ // 4


# ---------------------------------------------------------------------------
# Document loading
# ---------------------------------------------------------------------------


def unwrap_document(raw: dict[str, Any]) -> dict[str, Any] | None:
    """Accept CorpusDocument or wrapper envelopes used by experiment exports."""
    if "clips" in raw and "tracks" in raw:
        return raw
    for key in ("document", "corpusDocument", "project"):
        inner = raw.get(key)
        if isinstance(inner, dict) and "clips" in inner and "tracks" in inner:
            return inner
    # MusicProject-like (studio) — not CorpusDocument; skip
    return None


def iter_project_files(root: Path) -> Iterator[Path]:
    if root.is_file():
        if root.suffix.lower() == ".json":
            yield root
        return
    for path in sorted(root.rglob("*.json")):
        # Skip huge dataset artifacts / non-project dumps
        name = path.name.lower()
        if name in ("dataset.json", "comparison.json", "ownership.json", "report.json"):
            continue
        if "checkpoint" in path.parts or "shards" in path.parts:
            continue
        yield path


def load_documents(
    paths: Iterable[Path],
) -> list[tuple[str, dict[str, Any], dict[str, Any]]]:
    """
    Returns list of (project_id, document, meta).
    meta may include prompt/label from wrapper JSON.
    """
    out: list[tuple[str, dict[str, Any], dict[str, Any]]] = []
    for path in paths:
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(raw, list):
            for i, item in enumerate(raw):
                if not isinstance(item, dict):
                    continue
                doc = unwrap_document(item)
                if doc is None:
                    continue
                pid = str(doc.get("id") or f"{path.stem}.{i}")
                meta = {
                    "sourcePath": str(path),
                    "prompt": item.get("prompt"),
                    "label": item.get("label"),
                }
                out.append((pid, doc, meta))
            continue
        if not isinstance(raw, dict):
            continue
        doc = unwrap_document(raw)
        if doc is None:
            continue
        pid = str(doc.get("id") or path.stem)
        meta = {
            "sourcePath": str(path),
            "prompt": raw.get("prompt"),
            "label": raw.get("label"),
        }
        out.append((pid, doc, meta))
    return out


# ---------------------------------------------------------------------------
# Note extraction
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class AbsNote:
    pitch: int
    velocity: int
    start_tick: int
    duration_ticks: int
    track_id: str
    role: str


def _role_of(track: dict[str, Any]) -> str:
    role = str(track.get("role") or "")
    if role.startswith("role."):
        return role[5:]
    name = str(track.get("name") or "").lower()
    if name:
        return name
    return "unknown"


def extract_all_notes(document: dict[str, Any]) -> list[AbsNote]:
    track_role = {
        str(t.get("id")): _role_of(t) for t in document.get("tracks") or []
    }
    notes: list[AbsNote] = []
    for clip in document.get("clips") or []:
        tid = str(clip.get("trackId") or "")
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        base = int(clip.get("startTick") or 0)
        role = track_role.get(tid, "unknown")
        for n in content.get("notes") or []:
            try:
                notes.append(
                    AbsNote(
                        pitch=int(n["pitch"]),
                        velocity=int(n.get("velocity") or 80),
                        start_tick=base + int(n.get("startTick") or 0),
                        duration_ticks=max(1, int(n.get("durationTicks") or 1)),
                        track_id=tid,
                        role=role,
                    )
                )
            except (KeyError, TypeError, ValueError):
                continue
    return notes


def lead_melody_notes(document: dict[str, Any]) -> list[MelodyNote]:
    notes = extract_all_notes(document)
    lead = [n for n in notes if n.role in ("lead", "melody")]
    if not lead:
        # Prefer densest non-rhythm track
        by_role: dict[str, list[AbsNote]] = defaultdict(list)
        for n in notes:
            if n.role not in ("drums", "fx"):
                by_role[n.role].append(n)
        if by_role:
            role = max(by_role, key=lambda r: len(by_role[r]))
            lead = by_role[role]
    return [
        MelodyNote(
            pitch=n.pitch,
            velocity=n.velocity,
            start_tick=n.start_tick,
            duration_ticks=n.duration_ticks,
        )
        for n in sorted(lead, key=lambda x: (x.start_tick, x.pitch))
    ]


def document_bars(document: dict[str, Any]) -> int:
    timeline = document.get("timeline") or {}
    length = int(timeline.get("lengthTicks") or 0)
    if length > 0:
        return max(1, math.ceil(length / TICKS_PER_BAR))
    pf = (document.get("extensions") or {}).get("projectFoundation") or {}
    if pf.get("bars"):
        return max(1, int(pf["bars"]))
    notes = extract_all_notes(document)
    if not notes:
        return 8
    end = max(n.start_tick + n.duration_ticks for n in notes)
    return max(1, math.ceil(end / TICKS_PER_BAR))


# ---------------------------------------------------------------------------
# Metric primitives
# ---------------------------------------------------------------------------


def _shannon_entropy(counts: Counter[Any] | dict[Any, int]) -> float:
    total = sum(counts.values())
    if total <= 0:
        return 0.0
    ent = 0.0
    for c in counts.values():
        if c <= 0:
            continue
        p = c / total
        ent -= p * math.log2(p)
    return round(ent, 4)


def _hist_to_str(counter: Counter[int], *, limit: int = 24) -> str:
    """Compact histogram encoding: key:count|key:count …"""
    items = sorted(counter.items(), key=lambda kv: (-kv[1], kv[0]))[:limit]
    return "|".join(f"{k}:{v}" for k, v in items)


def rhythmic_entropy(notes: list[MelodyNote] | list[AbsNote]) -> dict[str, float]:
    """Entropy of inter-onset intervals (sixteenth grid) and onset positions in bar."""
    if len(notes) < 2:
        return {
            "rhythmicEntropyIoi": 0.0,
            "rhythmicEntropyOnsetGrid": 0.0,
            "uniqueIoiCount": 0,
        }
    ordered = sorted(notes, key=lambda n: n.start_tick)
    iois: list[int] = []
    for i in range(1, len(ordered)):
        delta = ordered[i].start_tick - ordered[i - 1].start_tick
        iois.append(max(0, delta // SIXTEENTH))
    onset_grid = [(n.start_tick // SIXTEENTH) % 16 for n in ordered]
    return {
        "rhythmicEntropyIoi": _shannon_entropy(Counter(iois)),
        "rhythmicEntropyOnsetGrid": _shannon_entropy(Counter(onset_grid)),
        "uniqueIoiCount": float(len(set(iois))),
    }


def interval_histogram(notes: list[MelodyNote]) -> dict[str, Any]:
    if len(notes) < 2:
        return {
            "intervalHistogram": "",
            "meanAbsInterval": 0.0,
            "intervalEntropy": 0.0,
            "stepwiseRate": 0.0,
            "leapRate": 0.0,
        }
    ordered = sorted(notes, key=lambda n: (n.start_tick, n.pitch))
    intervals = [ordered[i].pitch - ordered[i - 1].pitch for i in range(1, len(ordered))]
    hist = Counter(intervals)
    abs_vals = [abs(x) for x in intervals]
    stepwise = sum(1 for x in abs_vals if 1 <= x <= 2)
    leaps = sum(1 for x in abs_vals if x >= 5)
    n = len(intervals)
    return {
        "intervalHistogram": _hist_to_str(hist),
        "meanAbsInterval": round(sum(abs_vals) / n, 3),
        "intervalEntropy": _shannon_entropy(hist),
        "stepwiseRate": round(stepwise / n, 3),
        "leapRate": round(leaps / n, 3),
    }


def melodic_contour(notes: list[MelodyNote]) -> dict[str, Any]:
    if len(notes) < 2:
        return {
            "contour": "",
            "contourUp": 0,
            "contourDown": 0,
            "contourSame": 0,
            "contourDirectionChanges": 0,
            "pitchRange": 0,
            "pitchMean": 0.0,
        }
    ordered = sorted(notes, key=lambda n: (n.start_tick, n.pitch))
    dirs: list[str] = []
    for i in range(1, len(ordered)):
        d = ordered[i].pitch - ordered[i - 1].pitch
        if d > 0:
            dirs.append("U")
        elif d < 0:
            dirs.append("D")
        else:
            dirs.append("S")
    changes = sum(1 for i in range(1, len(dirs)) if dirs[i] != dirs[i - 1])
    pitches = [n.pitch for n in ordered]
    return {
        "contour": "".join(dirs),
        "contourUp": dirs.count("U"),
        "contourDown": dirs.count("D"),
        "contourSame": dirs.count("S"),
        "contourDirectionChanges": changes,
        "pitchRange": max(pitches) - min(pitches),
        "pitchMean": round(sum(pitches) / len(pitches), 2),
    }


def note_density_and_active_bars(
    notes: list[AbsNote] | list[MelodyNote],
    *,
    bars: int,
) -> dict[str, Any]:
    if bars <= 0:
        bars = 1
    bar_counts = [0] * bars
    for n in notes:
        bar = int(n.start_tick // TICKS_PER_BAR)
        if 0 <= bar < bars:
            bar_counts[bar] += 1
        elif bar >= bars:
            # extend conceptually into last bar bucket
            bar_counts[-1] += 1
    active = sum(1 for c in bar_counts if c > 0)
    total = len(notes)
    return {
        "noteCount": total,
        "noteDensityPerBar": round(total / bars, 3),
        "noteDensityPerBeat": round(total / (bars * 4), 3),
        "activeBars": active,
        "activeBarRate": round(active / bars, 3),
        "notesPerActiveBar": round(total / active, 3) if active else 0.0,
        "barNoteCounts": "|".join(str(c) for c in bar_counts),
    }


def track_activity(notes: list[AbsNote], *, bars: int) -> dict[str, Any]:
    by_role: dict[str, list[AbsNote]] = defaultdict(list)
    for n in notes:
        by_role[n.role].append(n)
    roles = sorted(by_role.keys())
    parts: list[str] = []
    active_roles = 0
    always_on = 0
    for role in roles:
        dens = note_density_and_active_bars(by_role[role], bars=bars)
        parts.append(f"{role}:{dens['noteCount']}/{dens['activeBars']}")
        if dens["noteCount"] > 0:
            active_roles += 1
        if dens["activeBarRate"] >= 0.95 and dens["noteCount"] > 0:
            always_on += 1
    return {
        "trackCountWithNotes": active_roles,
        "trackActivity": ";".join(parts),
        "tracksAlwaysOn": always_on,
        "wallOfSound": int(always_on >= 3),
    }


def harmonic_rhythm(document: dict[str, Any], notes: list[AbsNote], *, bars: int) -> dict[str, Any]:
    """
    Prefer harmony.spans change rate; else chord-track onset rate per bar.
    """
    harmony = document.get("harmony") or {}
    spans = harmony.get("spans") or []
    if isinstance(spans, list) and spans:
        starts = sorted(int(s.get("span", {}).get("startTick") or 0) for s in spans)
        changes = max(0, len(starts) - 1)
        # Unique start positions
        unique_starts = len(set(starts))
        return {
            "harmonicSpanCount": len(spans),
            "harmonicChangeCount": unique_starts,
            "harmonicRhythmPerBar": round(unique_starts / bars, 3) if bars else 0.0,
            "harmonicSource": "spans",
        }

    chord_notes = [n for n in notes if n.role in ("chords", "harmony", "keys", "pad", "pads")]
    # Chord "events" = unique onset ticks (block chords count once)
    onsets = {n.start_tick for n in chord_notes}
    return {
        "harmonicSpanCount": 0,
        "harmonicChangeCount": len(onsets),
        "harmonicRhythmPerBar": round(len(onsets) / bars, 3) if bars else 0.0,
        "harmonicSource": "chord_onsets",
    }


def clip_length_stats(document: dict[str, Any]) -> dict[str, Any]:
    lengths: list[int] = []
    midi_lengths: list[int] = []
    empty_count = 0
    for clip in document.get("clips") or []:
        length = int(clip.get("lengthTicks") or 0)
        lengths.append(length)
        kind = str(clip.get("kind") or "")
        content = clip.get("content") or {}
        if kind == "empty" or content.get("kind") == "empty":
            empty_count += 1
        elif content.get("kind") == "midi":
            midi_lengths.append(length)
    def _stats(vals: list[int], prefix: str) -> dict[str, Any]:
        if not vals:
            return {
                f"{prefix}Count": 0,
                f"{prefix}MeanTicks": 0.0,
                f"{prefix}MeanBeats": 0.0,
                f"{prefix}MinTicks": 0,
                f"{prefix}MaxTicks": 0,
                f"{prefix}HistogramBeats": "",
            }
        mean = sum(vals) / len(vals)
        beats = [round(v / PPQ, 2) for v in vals]
        # coarse beat bins
        beat_bins = Counter(int(b) for b in beats)
        return {
            f"{prefix}Count": len(vals),
            f"{prefix}MeanTicks": round(mean, 1),
            f"{prefix}MeanBeats": round(mean / PPQ, 3),
            f"{prefix}MinTicks": min(vals),
            f"{prefix}MaxTicks": max(vals),
            f"{prefix}HistogramBeats": _hist_to_str(beat_bins, limit=16),
        }

    out = _stats(lengths, "clip")
    out.update(_stats(midi_lengths, "midiClip"))
    out["emptyClipCount"] = empty_count
    out["clipLengthsTicks"] = "|".join(str(x) for x in lengths[:32])
    return out


def motif_and_phrase_metrics(document: dict[str, Any], lead: list[MelodyNote], *, bars: int) -> dict[str, Any]:
    phrases = extract_phrases_from_notes(lead) if lead else extract_phrases_from_corpus_document(document)
    metrics = evaluate_melody_phrases(lead, bars=bars, phrases=phrases or None)
    # Repeated phrase rate
    sigs = []
    for p in phrases:
        sig = motif_signature(p.notes)
        if sig is not None:
            sigs.append(sig.key)
    counts = Counter(sigs)
    repeated_phrase_keys = sum(1 for c in counts.values() if c >= 2)
    total_phrase_instances = len(sigs)
    max_repeat = max(counts.values()) if counts else 0
    return {
        "motifCount": metrics.motif_count,
        "repeatedMotifs": metrics.repeated_motifs,
        "motifRepetitionRate": round(
            (metrics.repeated_motifs / metrics.motif_count) if metrics.motif_count else 0.0,
            3,
        ),
        "phraseCount": metrics.phrase_count,
        "phraseSimilarity": metrics.phrase_similarity,
        "phraseDiversity": metrics.phrase_diversity,
        "meanPhraseLengthBeats": metrics.mean_phrase_length_beats,
        "repeatedPhraseKeys": repeated_phrase_keys,
        "repeatedPhraseRate": round(
            (sum(c for c in counts.values() if c >= 2) / total_phrase_instances)
            if total_phrase_instances
            else 0.0,
            3,
        ),
        "maxPhraseRepetition": max_repeat,
        "cadenceLocations": ",".join(str(x) for x in metrics.cadence_locations),
    }


def failure_flags(row: dict[str, Any]) -> str:
    """Heuristic tags for clustering recurring failures (not generative)."""
    flags: list[str] = []
    if row.get("noteCount", 0) == 0:
        flags.append("empty_project")
    if row.get("leadNoteCount", 0) == 0:
        flags.append("no_lead")
    if row.get("motifRepetitionRate", 0) == 0 and row.get("leadNoteCount", 0) >= 6:
        flags.append("no_motif_repeat")
    if row.get("rhythmicEntropyIoi", 0) >= 3.5:
        flags.append("chaotic_rhythm")
    if row.get("rhythmicEntropyIoi", 0) <= 0.5 and row.get("leadNoteCount", 0) >= 4:
        flags.append("static_rhythm")
    if row.get("pitchRange", 0) <= 2 and row.get("leadNoteCount", 0) >= 4:
        flags.append("flat_contour")
    if row.get("leapRate", 0) >= 0.45:
        flags.append("excessive_leaps")
    if row.get("activeBarRate", 0) <= 0.35:
        flags.append("sparse_timeline")
    if row.get("wallOfSound", 0) == 1:
        flags.append("wall_of_sound")
    if row.get("noteDensityPerBar", 0) >= 12:
        flags.append("overdense_lead")
    if row.get("meanAbsInterval", 0) >= 7:
        flags.append("jumpy_melody")
    if row.get("emptyClipCount", 0) == 0 and row.get("clipCount", 0) >= 3:
        flags.append("no_silence_clips")
    if row.get("harmonicRhythmPerBar", 0) <= 0.15 and row.get("bars", 8) >= 4:
        flags.append("static_harmony")
    return "|".join(flags)


@dataclass
class ProjectAnalysis:
    projectId: str
    sourcePath: str = ""
    prompt: str = ""
    label: str = ""
    melodySource: str = ""
    bars: int = 0
    metrics: dict[str, Any] = field(default_factory=dict)


def analyze_document(
    document: dict[str, Any],
    *,
    project_id: str,
    meta: dict[str, Any] | None = None,
) -> ProjectAnalysis:
    meta = meta or {}
    bars = document_bars(document)
    all_notes = extract_all_notes(document)
    lead = lead_melody_notes(document)
    pf = (document.get("extensions") or {}).get("projectFoundation") or {}

    row: dict[str, Any] = {
        "bars": bars,
        "leadNoteCount": len(lead),
        "totalNoteCount": len(all_notes),
    }
    row.update(motif_and_phrase_metrics(document, lead, bars=bars))
    row.update(rhythmic_entropy(lead))
    row.update(interval_histogram(lead))
    row.update(melodic_contour(lead))
    # Density / active bars for lead and whole project
    lead_dens = note_density_and_active_bars(lead, bars=bars)
    row["noteCount"] = lead_dens["noteCount"]
    row["noteDensityPerBar"] = lead_dens["noteDensityPerBar"]
    row["noteDensityPerBeat"] = lead_dens["noteDensityPerBeat"]
    row["activeBars"] = lead_dens["activeBars"]
    row["activeBarRate"] = lead_dens["activeBarRate"]
    row["notesPerActiveBar"] = lead_dens["notesPerActiveBar"]
    row["barNoteCounts"] = lead_dens["barNoteCounts"]

    all_dens = note_density_and_active_bars(all_notes, bars=bars)
    row["projectNoteDensityPerBar"] = all_dens["noteDensityPerBar"]
    row["projectActiveBars"] = all_dens["activeBars"]

    row.update(track_activity(all_notes, bars=bars))
    row.update(harmonic_rhythm(document, all_notes, bars=bars))
    row.update(clip_length_stats(document))
    row["failureFlags"] = failure_flags(row)

    return ProjectAnalysis(
        projectId=project_id,
        sourcePath=str(meta.get("sourcePath") or ""),
        prompt=str(meta.get("prompt") or document.get("metadata", {}).get("title") or ""),
        label=str(meta.get("label") or ""),
        melodySource=str(pf.get("melodySource") or ""),
        bars=bars,
        metrics=row,
    )


def analysis_to_flat_row(a: ProjectAnalysis) -> dict[str, Any]:
    flat = {
        "projectId": a.projectId,
        "sourcePath": a.sourcePath,
        "prompt": a.prompt,
        "label": a.label,
        "melodySource": a.melodySource,
        "bars": a.bars,
    }
    flat.update(a.metrics)
    return flat


CSV_COLUMNS: list[str] = [
    "projectId",
    "sourcePath",
    "prompt",
    "label",
    "melodySource",
    "bars",
    # Motif / phrases
    "motifCount",
    "repeatedMotifs",
    "motifRepetitionRate",
    "phraseCount",
    "phraseSimilarity",
    "phraseDiversity",
    "meanPhraseLengthBeats",
    "repeatedPhraseKeys",
    "repeatedPhraseRate",
    "maxPhraseRepetition",
    "cadenceLocations",
    # Rhythm
    "rhythmicEntropyIoi",
    "rhythmicEntropyOnsetGrid",
    "uniqueIoiCount",
    # Intervals / contour
    "intervalHistogram",
    "meanAbsInterval",
    "intervalEntropy",
    "stepwiseRate",
    "leapRate",
    "contour",
    "contourUp",
    "contourDown",
    "contourSame",
    "contourDirectionChanges",
    "pitchRange",
    "pitchMean",
    # Density
    "leadNoteCount",
    "noteCount",
    "noteDensityPerBar",
    "noteDensityPerBeat",
    "activeBars",
    "activeBarRate",
    "notesPerActiveBar",
    "barNoteCounts",
    "totalNoteCount",
    "projectNoteDensityPerBar",
    "projectActiveBars",
    # Tracks
    "trackCountWithNotes",
    "trackActivity",
    "tracksAlwaysOn",
    "wallOfSound",
    # Harmony
    "harmonicSpanCount",
    "harmonicChangeCount",
    "harmonicRhythmPerBar",
    "harmonicSource",
    # Clips
    "clipCount",
    "clipMeanTicks",
    "clipMeanBeats",
    "clipMinTicks",
    "clipMaxTicks",
    "clipHistogramBeats",
    "midiClipCount",
    "midiClipMeanTicks",
    "midiClipMeanBeats",
    "midiClipMinTicks",
    "midiClipMaxTicks",
    "midiClipHistogramBeats",
    "emptyClipCount",
    "clipLengthsTicks",
    # Patterns
    "failureFlags",
]


def write_analyses_csv(rows: list[dict[str, Any]], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_COLUMNS, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k, "") for k in CSV_COLUMNS})


def summarize_failure_patterns(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Aggregate failureFlags across a batch for quick pattern discovery."""
    counter: Counter[str] = Counter()
    for row in rows:
        flags = str(row.get("failureFlags") or "")
        if not flags:
            counter["(none)"] += 1
            continue
        for flag in flags.split("|"):
            if flag:
                counter[flag] += 1
    total = max(1, len(rows))
    return [
        {"flag": flag, "count": count, "rate": round(count / total, 3)}
        for flag, count in counter.most_common()
    ]


def write_pattern_summary_csv(summary: list[dict[str, Any]], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["flag", "count", "rate"])
        writer.writeheader()
        for row in summary:
            writer.writerow(row)


__all__ = [
    "CSV_COLUMNS",
    "ProjectAnalysis",
    "analyze_document",
    "analysis_to_flat_row",
    "iter_project_files",
    "load_documents",
    "summarize_failure_patterns",
    "write_analyses_csv",
    "write_pattern_summary_csv",
]
