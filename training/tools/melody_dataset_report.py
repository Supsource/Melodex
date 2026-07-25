#!/usr/bin/env python3
"""
Densified melody dataset report + validation gate.

Do not train until this exits 0 (validation passed).

Usage:
  cd training && .venv/bin/python -m tools.melody_dataset_report \\
    --dataset outputs/datasets/melody_events/dataset.json \\
    --source-docs outputs/analysis/baseline_keepable/projects \\
    --out outputs/datasets/melody_events/report
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.melody_decode import (
    DUR_HI,
    DUR_LO,
    ONSET_HI,
    ONSET_LO,
    PITCH_HI,
    PITCH_LO,
    PPQ,
    SIXTEENTH,
    VEL_HI,
    VEL_LO,
    MelodyNote,
    decode_melody_events_from_type_ids,
    is_duration_type_id,
    is_onset_type_id,
    is_pitch_type_id,
    is_velocity_type_id,
)
from generation.phrase_intelligence import extract_phrases_from_notes

TICKS_PER_BAR = PPQ * 4

# Validation thresholds (gate training)
MIN_SONGS = 50
MIN_NOTES = 4
MAX_EMPTY_RATE = 0.02
MAX_SHORT_RATE = 0.05
MAX_DUPLICATE_RATE = 0.15
MAX_CORRUPT_RATE = 0.02
MIN_PITCH_ENTROPY = 2.0  # bits; flag extreme pitch collapse


def _percentile(vals: list[float], p: float) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    k = (len(s) - 1) * (p / 100.0)
    f = math.floor(k)
    c = math.ceil(k)
    if f == c:
        return float(s[int(k)])
    return float(s[f] * (c - k) + s[c] * (k - f))


def _hist_str(counter: Counter[Any], *, limit: int = 20) -> str:
    items = sorted(counter.items(), key=lambda kv: (-kv[1], str(kv[0])))[:limit]
    return ", ".join(f"{k}:{v}" for k, v in items)


def _entropy(counter: Counter[Any]) -> float:
    total = sum(counter.values())
    if total <= 0:
        return 0.0
    ent = 0.0
    for c in counter.values():
        if c <= 0:
            continue
        p = c / total
        ent -= p * math.log2(p)
    return round(ent, 4)


def _token_band(tid: int) -> str:
    if tid == 0:
        return "PAD"
    if tid == 1:
        return "EOS"
    if is_pitch_type_id(tid):
        return "PITCH"
    if is_velocity_type_id(tid):
        return "VELOCITY"
    if is_onset_type_id(tid):
        return "ONSET"
    if is_duration_type_id(tid):
        return "DURATION"
    return "OTHER"


def load_source_index(source_dir: Path | None) -> dict[str, dict[str, Any]]:
    """Map documentId → metadata from wrapper/export JSON."""
    index: dict[str, dict[str, Any]] = {}
    if source_dir is None or not source_dir.exists():
        return index
    paths = [source_dir] if source_dir.is_file() else sorted(source_dir.rglob("*.json"))
    for path in paths:
        if path.name in ("dataset.json", "comparison.json", "ownership.json"):
            continue
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        doc = raw
        meta: dict[str, Any] = {"sourcePath": str(path)}
        if isinstance(raw, dict) and "document" in raw:
            doc = raw["document"]
            meta["prompt"] = raw.get("prompt")
            meta["label"] = raw.get("label")
        if not isinstance(doc, dict) or "tracks" not in doc:
            continue
        doc_id = str(doc.get("id") or path.stem)
        timeline = doc.get("timeline") or {}
        length = int(timeline.get("lengthTicks") or 0)
        bars = max(1, math.ceil(length / TICKS_PER_BAR)) if length else 8
        bpm = float(timeline.get("defaultBpm") or 0) or None
        genre_ids = (doc.get("metadata") or {}).get("genreIds") or []
        genre = None
        if genre_ids:
            genre = str(genre_ids[0]).replace("genre.", "")
        pf = (doc.get("extensions") or {}).get("projectFoundation") or {}
        if isinstance(pf.get("productionPlan"), dict):
            pp = pf["productionPlan"]
            genre = genre or pp.get("genre")
            bpm = bpm or pp.get("tempoBpm")
            bars = int(pp.get("bars") or bars)
        index[doc_id] = {
            **meta,
            "bars": bars,
            "tempoBpm": bpm,
            "genre": genre,
            "title": (doc.get("metadata") or {}).get("title"),
        }
    return index


def analyze_sequence(
    seq: dict[str, Any],
    *,
    source_meta: dict[str, Any] | None,
) -> dict[str, Any]:
    doc_id = str(seq.get("documentId") or "")
    type_ids = [int(x) for x in seq.get("typeIds") or []]
    valid = int(seq.get("validTokenCount") or 0)
    active = type_ids[:valid] if valid > 0 else [t for t in type_ids if t != 0]

    notes = decode_melody_events_from_type_ids(active)
    corrupt_reasons: list[str] = []

    # Structural token checks
    if not active:
        corrupt_reasons.append("no_tokens")
    elif active and active[-1] != 1 and 1 not in active[-3:]:
        # EOS preferred but not strictly required for decode
        pass
    pad_in_active = sum(1 for t in active if t == 0)
    if pad_in_active:
        corrupt_reasons.append("pad_inside_valid")

    # Incomplete quartets: pitch without companions
    i = 0
    incomplete = 0
    while i < len(active):
        tid = active[i]
        if is_pitch_type_id(tid):
            window = active[i + 1 : i + 8]
            has_on = any(is_onset_type_id(t) for t in window)
            has_dur = any(is_duration_type_id(t) for t in window)
            if not (has_on and has_dur):
                incomplete += 1
            i += 1
            continue
        i += 1
    if incomplete > 0 and not notes:
        corrupt_reasons.append(f"incomplete_events:{incomplete}")

    # Out-of-band tokens
    oob = [
        t
        for t in active
        if t not in (0, 1)
        and not (
            is_pitch_type_id(t)
            or is_velocity_type_id(t)
            or is_onset_type_id(t)
            or is_duration_type_id(t)
        )
    ]
    if oob:
        corrupt_reasons.append(f"oob_tokens:{len(oob)}")

    empty = len(notes) == 0
    short = 0 < len(notes) < MIN_NOTES

    pitches = [n.pitch for n in notes]
    durs = [n.duration_ticks // SIXTEENTH for n in notes]
    onsets = [n.start_tick // SIXTEENTH for n in notes]
    ioi = []
    ordered = sorted(notes, key=lambda n: n.start_tick)
    for j in range(1, len(ordered)):
        ioi.append(max(0, (ordered[j].start_tick - ordered[j - 1].start_tick) // SIXTEENTH))

    phrases = extract_phrases_from_notes(notes) if notes else []
    phrase_lens = [round(p.length_beats, 2) for p in phrases]

    end_tick = max((n.start_tick + n.duration_ticks for n in notes), default=0)
    bars_from_notes = max(1, math.ceil(end_tick / TICKS_PER_BAR)) if notes else 0

    meta = source_meta or {}
    bars = int(meta.get("bars") or bars_from_notes or 0)
    tempo = meta.get("tempoBpm")
    genre = meta.get("genre")

    # Content fingerprint for duplicates (pitch+rel onset+dur)
    if notes:
        anchor = notes[0].start_tick
        fp_parts = [
            f"{n.pitch}:{(n.start_tick - anchor) // SIXTEENTH}:{n.duration_ticks // SIXTEENTH}"
            for n in sorted(notes, key=lambda x: (x.start_tick, x.pitch))
        ]
        fingerprint = hashlib.sha1("|".join(fp_parts).encode()).hexdigest()[:16]
    else:
        fingerprint = hashlib.sha1(doc_id.encode()).hexdigest()[:16]

    token_bands = Counter(_token_band(t) for t in active)

    return {
        "documentId": doc_id,
        "split": seq.get("_split", ""),
        "noteCount": len(notes),
        "tokenCount": len(active),
        "validTokenCount": valid,
        "empty": empty,
        "short": short,
        "corrupt": bool(corrupt_reasons),
        "corruptReasons": corrupt_reasons,
        "melodyLengthTicks": end_tick,
        "melodyLengthBeats": round(end_tick / PPQ, 3) if end_tick else 0.0,
        "bars": bars,
        "barsFromNotes": bars_from_notes,
        "tempoBpm": tempo,
        "genre": genre,
        "pitchMin": min(pitches) if pitches else None,
        "pitchMax": max(pitches) if pitches else None,
        "pitchMean": round(sum(pitches) / len(pitches), 2) if pitches else None,
        "pitchRange": (max(pitches) - min(pitches)) if pitches else 0,
        "durationHist": dict(Counter(durs)),
        "onsetGridHist": dict(Counter(o % 16 for o in onsets)) if onsets else {},
        "ioiHist": dict(Counter(ioi)) if ioi else {},
        "phraseCount": len(phrases),
        "phraseLengthsBeats": phrase_lens,
        "meanPhraseLengthBeats": round(sum(phrase_lens) / len(phrase_lens), 3)
        if phrase_lens
        else 0.0,
        "fingerprint": fingerprint,
        "tokenBands": dict(token_bands),
        "notes": notes,
        "prompt": meta.get("prompt"),
        "sourcePath": meta.get("sourcePath"),
    }


def build_report(
    analyses: list[dict[str, Any]],
    *,
    dataset_path: Path,
    sample_n: int = 20,
    seed: int = 42,
) -> tuple[dict[str, Any], list[dict[str, Any]], bool, list[str]]:
    n = len(analyses)
    songs = len({a["documentId"] for a in analyses})
    melodies = n  # one densified melody stream per sequence
    unique_fps = len({a["fingerprint"] for a in analyses if a["noteCount"] > 0})

    # Same documentId appearing with different musical fingerprints = packing/ID bug
    id_to_fps: dict[str, set[str]] = defaultdict(set)
    for a in analyses:
        if a["noteCount"] > 0:
            id_to_fps[a["documentId"]].add(a["fingerprint"])
    id_collisions = sum(1 for fps in id_to_fps.values() if len(fps) > 1)

    note_counts = [a["noteCount"] for a in analyses]
    lengths_beats = [a["melodyLengthBeats"] for a in analyses if a["noteCount"] > 0]
    bars_list = [a["bars"] for a in analyses if a["bars"]]
    tempos = [float(a["tempoBpm"]) for a in analyses if a.get("tempoBpm")]
    genres = Counter(str(a["genre"]) for a in analyses if a.get("genre"))

    all_pitches: list[int] = []
    dur_hist: Counter[int] = Counter()
    ioi_hist: Counter[int] = Counter()
    phrase_lens: list[float] = []
    band_hist: Counter[str] = Counter()
    pitch_hist: Counter[int] = Counter()

    for a in analyses:
        for nte in a["notes"]:
            all_pitches.append(nte.pitch)
            pitch_hist[nte.pitch] += 1
        for k, v in (a.get("durationHist") or {}).items():
            dur_hist[int(k)] += int(v)
        for k, v in (a.get("ioiHist") or {}).items():
            ioi_hist[int(k)] += int(v)
        phrase_lens.extend(a.get("phraseLengthsBeats") or [])
        for k, v in (a.get("tokenBands") or {}).items():
            band_hist[str(k)] += int(v)

    empty = sum(1 for a in analyses if a["empty"])
    short = sum(1 for a in analyses if a["short"])
    corrupt = sum(1 for a in analyses if a["corrupt"])

    fp_counts = Counter(a["fingerprint"] for a in analyses if a["noteCount"] > 0)
    duplicate_groups = {fp: c for fp, c in fp_counts.items() if c >= 2}
    duplicate_sequences = sum(c - 1 for c in duplicate_groups.values())
    duplicate_rate = duplicate_sequences / max(1, n)

    # Token frequency imbalance: pitch class collapse / pad dominance
    total_tokens = sum(band_hist.values()) or 1
    pad_rate = band_hist.get("PAD", 0) / total_tokens
    pitch_share = band_hist.get("PITCH", 0) / total_tokens
    expected_quartet = 0.25  # roughly equal pitch/vel/onset/dur among event tokens
    event_tokens = (
        band_hist.get("PITCH", 0)
        + band_hist.get("VELOCITY", 0)
        + band_hist.get("ONSET", 0)
        + band_hist.get("DURATION", 0)
    ) or 1
    band_shares = {
        "PITCH": band_hist.get("PITCH", 0) / event_tokens,
        "VELOCITY": band_hist.get("VELOCITY", 0) / event_tokens,
        "ONSET": band_hist.get("ONSET", 0) / event_tokens,
        "DURATION": band_hist.get("DURATION", 0) / event_tokens,
    }
    imbalance = any(abs(v - expected_quartet) > 0.12 for v in band_shares.values())
    pitch_entropy = _entropy(pitch_hist)

    issues = {
        "emptyMelodies": empty,
        "emptyRate": round(empty / max(1, n), 4),
        "extremelyShortSequences": short,
        "shortRate": round(short / max(1, n), 4),
        "duplicateSongGroups": len(duplicate_groups),
        "duplicateExtraSequences": duplicate_sequences,
        "duplicateRate": round(duplicate_rate, 4),
        "documentIdCollisions": id_collisions,
        "uniqueMelodyFingerprints": unique_fps,
        "corruptExamples": corrupt,
        "corruptRate": round(corrupt / max(1, n), 4),
        "tokenFrequencyImbalance": imbalance,
        "padRateInActive": round(pad_rate, 4),
        "pitchEntropyBits": pitch_entropy,
        "eventBandShares": {k: round(v, 3) for k, v in band_shares.items()},
    }

    failures: list[str] = []
    if songs < MIN_SONGS:
        failures.append(f"too_few_songs:{songs}<{MIN_SONGS}")
    if unique_fps < MIN_SONGS:
        failures.append(f"too_few_unique_melodies:{unique_fps}<{MIN_SONGS}")
    if id_collisions > 0:
        failures.append(f"document_id_collisions:{id_collisions}")
    if issues["emptyRate"] > MAX_EMPTY_RATE:
        failures.append(f"empty_rate:{issues['emptyRate']}>{MAX_EMPTY_RATE}")
    if issues["shortRate"] > MAX_SHORT_RATE:
        failures.append(f"short_rate:{issues['shortRate']}>{MAX_SHORT_RATE}")
    if issues["duplicateRate"] > MAX_DUPLICATE_RATE:
        failures.append(f"duplicate_rate:{issues['duplicateRate']}>{MAX_DUPLICATE_RATE}")
    if issues["corruptRate"] > MAX_CORRUPT_RATE:
        failures.append(f"corrupt_rate:{issues['corruptRate']}>{MAX_CORRUPT_RATE}")
    if pitch_entropy < MIN_PITCH_ENTROPY and n >= 10:
        failures.append(f"pitch_entropy_collapse:{pitch_entropy}<{MIN_PITCH_ENTROPY}")
    if imbalance and pitch_share < 0.15:
        failures.append("severe_token_band_imbalance")

    passed = len(failures) == 0

    report = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "datasetPath": str(dataset_path),
        "validationPassed": passed,
        "validationFailures": failures,
        "summary": {
            "numberOfSongs": songs,
            "numberOfMelodies": melodies,
            "numberOfUniqueMelodyFingerprints": unique_fps,
            "numberOfSequences": n,
            "averageMelodyLengthBeats": round(
                sum(lengths_beats) / len(lengths_beats), 3
            )
            if lengths_beats
            else 0.0,
            "averageMelodyLengthBars": round(
                (sum(lengths_beats) / len(lengths_beats)) / 4.0, 3
            )
            if lengths_beats
            else 0.0,
            "averageBars": round(sum(bars_list) / len(bars_list), 3) if bars_list else 0.0,
            "averageNoteCount": round(sum(note_counts) / len(note_counts), 3)
            if note_counts
            else 0.0,
        },
        "noteCountDistribution": {
            "min": min(note_counts) if note_counts else 0,
            "p25": round(_percentile([float(x) for x in note_counts], 25), 2),
            "p50": round(_percentile([float(x) for x in note_counts], 50), 2),
            "p75": round(_percentile([float(x) for x in note_counts], 75), 2),
            "p90": round(_percentile([float(x) for x in note_counts], 90), 2),
            "max": max(note_counts) if note_counts else 0,
            "histogram": dict(Counter(note_counts)),
        },
        "pitchRange": {
            "globalMin": min(all_pitches) if all_pitches else None,
            "globalMax": max(all_pitches) if all_pitches else None,
            "mean": round(sum(all_pitches) / len(all_pitches), 2) if all_pitches else None,
            "entropyBits": pitch_entropy,
            "topPitches": _hist_str(pitch_hist, limit=16),
        },
        "rhythmDistribution": {
            "durationSixteenths": _hist_str(dur_hist, limit=16),
            "ioiSixteenths": _hist_str(ioi_hist, limit=16),
            "durationEntropy": _entropy(dur_hist),
            "ioiEntropy": _entropy(ioi_hist),
        },
        "phraseLengthDistribution": {
            "count": len(phrase_lens),
            "meanBeats": round(sum(phrase_lens) / len(phrase_lens), 3)
            if phrase_lens
            else 0.0,
            "p50": round(_percentile(phrase_lens, 50), 3) if phrase_lens else 0.0,
            "p90": round(_percentile(phrase_lens, 90), 3) if phrase_lens else 0.0,
            "histogramBeatsRounded": dict(
                Counter(int(round(x)) for x in phrase_lens)
            ),
        },
        "tempoDistribution": {
            "countWithTempo": len(tempos),
            "mean": round(sum(tempos) / len(tempos), 2) if tempos else None,
            "min": min(tempos) if tempos else None,
            "max": max(tempos) if tempos else None,
            "histogramRounded": dict(Counter(int(round(t / 5) * 5) for t in tempos)),
        },
        "genreDistribution": dict(genres),
        "tokenBands": dict(band_hist),
        "issues": issues,
        "thresholds": {
            "MIN_SONGS": MIN_SONGS,
            "MIN_NOTES": MIN_NOTES,
            "MAX_EMPTY_RATE": MAX_EMPTY_RATE,
            "MAX_SHORT_RATE": MAX_SHORT_RATE,
            "MAX_DUPLICATE_RATE": MAX_DUPLICATE_RATE,
            "MAX_CORRUPT_RATE": MAX_CORRUPT_RATE,
            "MIN_PITCH_ENTROPY": MIN_PITCH_ENTROPY,
        },
    }

    rng = random.Random(seed)
    candidates = [a for a in analyses if a["noteCount"] > 0] or analyses
    sample = rng.sample(candidates, k=min(sample_n, len(candidates)))
    sample_out = []
    for a in sample:
        sample_out.append(
            {
                "documentId": a["documentId"],
                "prompt": a.get("prompt"),
                "genre": a.get("genre"),
                "tempoBpm": a.get("tempoBpm"),
                "bars": a["bars"],
                "noteCount": a["noteCount"],
                "melodyLengthBeats": a["melodyLengthBeats"],
                "pitchRange": a["pitchRange"],
                "phraseCount": a["phraseCount"],
                "phraseLengthsBeats": a["phraseLengthsBeats"],
                "empty": a["empty"],
                "short": a["short"],
                "corrupt": a["corrupt"],
                "corruptReasons": a["corruptReasons"],
                "decodedNotes": [
                    {
                        "pitch": n.pitch,
                        "velocity": n.velocity,
                        "startTick": n.start_tick,
                        "durationTicks": n.duration_ticks,
                        "startBeat": round(n.start_tick / PPQ, 3),
                        "durationBeats": round(n.duration_ticks / PPQ, 3),
                    }
                    for n in a["notes"][:48]
                ],
            }
        )

    return report, sample_out, passed, failures


def write_markdown(
    report: dict[str, Any],
    samples: list[dict[str, Any]],
    path: Path,
) -> None:
    s = report["summary"]
    issues = report["issues"]
    lines = [
        "# Densified Melody Dataset Report",
        "",
        f"Generated: `{report['generatedAt']}`",
        f"Dataset: `{report['datasetPath']}`",
        "",
        f"## Validation: {'PASSED' if report['validationPassed'] else 'FAILED'}",
        "",
    ]
    if report["validationFailures"]:
        lines.append("Failures:")
        for f in report["validationFailures"]:
            lines.append(f"- `{f}`")
        lines.append("")
        lines.append("**Do not train until validation passes.**")
        lines.append("")
    else:
        lines.append("Dataset cleared the gate thresholds. Training may proceed.")
        lines.append("")

    lines.extend(
        [
            "## Summary",
            "",
            f"- Number of songs (unique documentId): **{s['numberOfSongs']}**",
            f"- Number of melodies / sequences: **{s['numberOfMelodies']}**",
            f"- Unique melody fingerprints: **{s['numberOfUniqueMelodyFingerprints']}**",
            f"- Average melody length: **{s['averageMelodyLengthBeats']}** beats "
            f"({s['averageMelodyLengthBars']} bars)",
            f"- Average bars (metadata): **{s['averageBars']}**",
            f"- Average note count: **{s['averageNoteCount']}**",
            "",
            "## Note count distribution",
            "",
            f"- min / p25 / p50 / p75 / p90 / max: "
            f"{report['noteCountDistribution']['min']} / "
            f"{report['noteCountDistribution']['p25']} / "
            f"{report['noteCountDistribution']['p50']} / "
            f"{report['noteCountDistribution']['p75']} / "
            f"{report['noteCountDistribution']['p90']} / "
            f"{report['noteCountDistribution']['max']}",
            "",
            "## Pitch range",
            "",
            f"- Global: {report['pitchRange']['globalMin']}–{report['pitchRange']['globalMax']} "
            f"(mean {report['pitchRange']['mean']})",
            f"- Entropy: {report['pitchRange']['entropyBits']} bits",
            f"- Top pitches: {report['pitchRange']['topPitches']}",
            "",
            "## Rhythm distribution",
            "",
            f"- Duration (sixteenths): {report['rhythmDistribution']['durationSixteenths']}",
            f"- IOI (sixteenths): {report['rhythmDistribution']['ioiSixteenths']}",
            f"- Duration entropy: {report['rhythmDistribution']['durationEntropy']}",
            f"- IOI entropy: {report['rhythmDistribution']['ioiEntropy']}",
            "",
            "## Phrase length distribution",
            "",
            f"- Phrases: {report['phraseLengthDistribution']['count']}",
            f"- Mean / p50 / p90 (beats): "
            f"{report['phraseLengthDistribution']['meanBeats']} / "
            f"{report['phraseLengthDistribution']['p50']} / "
            f"{report['phraseLengthDistribution']['p90']}",
            f"- Histogram (rounded beats): "
            f"{report['phraseLengthDistribution']['histogramBeatsRounded']}",
            "",
            "## Tempo distribution",
            "",
            f"- With tempo metadata: {report['tempoDistribution']['countWithTempo']}",
            f"- Mean / min / max: {report['tempoDistribution']['mean']} / "
            f"{report['tempoDistribution']['min']} / {report['tempoDistribution']['max']}",
            f"- Histogram (±5 BPM bins): {report['tempoDistribution']['histogramRounded']}",
            "",
            "## Genre distribution",
            "",
            f"- {report['genreDistribution'] or '(none)'}",
            "",
            "## Token bands",
            "",
            f"- {report['tokenBands']}",
            "",
            "## Issue detection",
            "",
            f"- Empty melodies: {issues['emptyMelodies']} (rate {issues['emptyRate']})",
            f"- Extremely short (<{MIN_NOTES} notes): {issues['extremelyShortSequences']} "
            f"(rate {issues['shortRate']})",
            f"- Duplicate song groups (identical fingerprints): {issues['duplicateSongGroups']} "
            f"(extra seqs {issues['duplicateExtraSequences']}, rate {issues['duplicateRate']})",
            f"- DocumentId collisions (same id, different music): {issues['documentIdCollisions']}",
            f"- Unique melody fingerprints: {issues['uniqueMelodyFingerprints']}",
            f"- Corrupt examples: {issues['corruptExamples']} (rate {issues['corruptRate']})",
            f"- Token frequency imbalance: {issues['tokenFrequencyImbalance']} "
            f"(shares {issues['eventBandShares']})",
            f"- Pitch entropy: {issues['pitchEntropyBits']} bits",
            "",
            f"## Sample decoded examples ({len(samples)})",
            "",
            "See `samples.json` for full note lists. Preview:",
            "",
        ]
    )
    for i, sm in enumerate(samples, 1):
        preview = sm["decodedNotes"][:6]
        preview_str = ", ".join(
            f"p{n['pitch']}@{n['startBeat']}b×{n['durationBeats']}b" for n in preview
        )
        lines.append(
            f"{i}. `{sm['documentId']}` notes={sm['noteCount']} "
            f"bars={sm['bars']} genre={sm.get('genre')} — {preview_str}"
        )
    lines.append("")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Melody densified dataset report + gate")
    parser.add_argument(
        "--dataset",
        type=Path,
        default=ROOT / "outputs" / "datasets" / "melody_events" / "dataset.json",
    )
    parser.add_argument(
        "--source-docs",
        type=Path,
        default=None,
        help="Optional CorpusDocument exports for tempo/genre/bars metadata",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Output directory (default: alongside dataset)",
    )
    parser.add_argument("--sample", type=int, default=20)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args(argv)

    dataset_path = args.dataset.resolve()
    if not dataset_path.is_file():
        print(f"[error] dataset not found: {dataset_path}", file=sys.stderr)
        return 2

    raw = json.loads(dataset_path.read_text(encoding="utf-8"))
    source_dir = args.source_docs
    if source_dir is None:
        # Infer from manifest sourceDatasets
        sources = (raw.get("manifest") or {}).get("sourceDatasets") or []
        if sources:
            cand = Path(sources[0])
            if not cand.is_absolute():
                cand = ROOT / cand
            if cand.exists():
                source_dir = cand
    source_index = load_source_index(source_dir)

    analyses: list[dict[str, Any]] = []
    for shard in raw.get("shards") or []:
        split = str(shard.get("split") or "")
        for seq in shard.get("sequences") or []:
            seq = dict(seq)
            seq["_split"] = split
            meta = source_index.get(str(seq.get("documentId") or ""))
            analyses.append(analyze_sequence(seq, source_meta=meta))

    report, samples, passed, failures = build_report(
        analyses, dataset_path=dataset_path, sample_n=args.sample, seed=args.seed
    )

    out_dir = args.out or (dataset_path.parent / "report")
    out_dir = out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "report.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )
    (out_dir / "samples.json").write_text(
        json.dumps(samples, indent=2) + "\n", encoding="utf-8"
    )
    write_markdown(report, samples, out_dir / "REPORT.md")
    (out_dir / "validation.json").write_text(
        json.dumps(
            {
                "passed": passed,
                "failures": failures,
                "generatedAt": report["generatedAt"],
                "datasetPath": str(dataset_path),
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    print(f"[melody_dataset_report] wrote {out_dir / 'REPORT.md'}")
    print(f"[melody_dataset_report] validation={'PASSED' if passed else 'FAILED'}")
    if failures:
        for f in failures:
            print(f"  - {f}")
        print("[melody_dataset_report] Do not train until validation passes.")
        return 1
    print("[melody_dataset_report] Dataset may proceed to training.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
