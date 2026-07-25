#!/usr/bin/env python3
"""
Validate CorpusDocument JSON trees written by the real corpus pipeline.

Does not train. Exit 0 only when validation passes.

Usage:
  cd training && .venv/bin/python -m tools.corpus_report \\
    --corpus-dir outputs/corpus/real \\
    --out outputs/corpus/real/report
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

MIN_SONGS = 50
MAX_CORRUPTION_RATE = 0.02
MAX_DUPLICATE_CONTENT_RATE = 0.05
MIN_PITCH_ENTROPY = 2.5
MIN_DISTINCT_PITCHES = 12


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


def _iter_notes(doc: dict[str, Any]) -> list[dict[str, Any]]:
    notes: list[dict[str, Any]] = []
    for clip in doc.get("clips") or []:
        content = clip.get("content") or {}
        kind = content.get("kind")
        if kind not in ("midi", "hybrid"):
            continue
        clip_start = int(clip.get("startTick") or 0)
        for n in content.get("notes") or []:
            notes.append(
                {
                    "trackId": str(clip.get("trackId") or ""),
                    "absStart": clip_start + int(n.get("startTick") or 0),
                    "durationTicks": int(n.get("durationTicks") or 0),
                    "pitch": int(n.get("pitch") or 0),
                    "velocity": int(n.get("velocity") or 0),
                }
            )
    return notes


def _content_fingerprint(doc: dict[str, Any]) -> str:
    notes = _iter_notes(doc)
    note_keys = sorted(
        f"{n['trackId']}:{n['absStart']}:{n['durationTicks']}:{n['pitch']}:{n['velocity']}"
        for n in notes
    )
    timeline = doc.get("timeline") or {}
    tempos = sorted(
        f"{s.get('startTick')}:{s.get('bpm')}" for s in (timeline.get("tempoSpans") or [])
    )
    meters = sorted(
        f"{s.get('startTick')}:{s.get('numerator')}/{s.get('denominator')}:{s.get('timeSignatureId')}"
        for s in (timeline.get("meterSpans") or [])
    )
    roles = sorted(
        f"{t.get('id')}:{t.get('role')}:{t.get('instrumentId')}"
        for t in (doc.get("tracks") or [])
    )
    regions = sorted(
        f"{r.get('kind')}:{(r.get('span') or {}).get('startTick')}:{(r.get('span') or {}).get('lengthTicks')}"
        for r in (timeline.get("regions") or [])
    )
    payload = "\n".join(
        [
            str(timeline.get("ppq") or ""),
            "|".join(tempos),
            "|".join(meters),
            "|".join(roles),
            "|".join(regions),
            "|".join(note_keys),
        ]
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:32]


def _inspect(doc: dict[str, Any]) -> dict[str, Any]:
    corrupt: list[str] = []
    doc_id = str(doc.get("id") or "")
    if not doc_id:
        corrupt.append("missing_document_id")
    timeline = doc.get("timeline") or {}
    if not timeline.get("ppq"):
        corrupt.append("invalid_ppq")
    tracks = doc.get("tracks") or []
    if not tracks:
        corrupt.append("no_tracks")
    notes = _iter_notes(doc)
    if not notes:
        corrupt.append("no_notes")
    for n in notes:
        if not (0 <= n["pitch"] <= 127):
            corrupt.append("pitch_out_of_range")
            break
        if n["durationTicks"] <= 0:
            corrupt.append("non_positive_duration")
            break
        if not (0 <= n["velocity"] <= 127):
            corrupt.append("velocity_out_of_range")
            break

    length = int(timeline.get("lengthTicks") or 0)
    if length <= 0:
        for clip in doc.get("clips") or []:
            length = max(length, int(clip.get("startTick") or 0) + int(clip.get("lengthTicks") or 0))
        for n in notes:
            length = max(length, n["absStart"] + n["durationTicks"])
    length = max(length, 1)

    meter = (timeline.get("meterSpans") or [{}])[0]
    num = int(meter.get("numerator") or 4)
    den = int(meter.get("denominator") or 4)
    ppq = int(timeline.get("ppq") or 480)
    ticks_per_bar = ppq * num * (4 / den)
    bars = length / max(ticks_per_bar, 1)

    tempo_spans = timeline.get("tempoSpans") or []
    tempo = float((tempo_spans[0] or {}).get("bpm") or timeline.get("defaultBpm") or 120)
    for s in tempo_spans:
        if int(s.get("startTick") or -1) == 0:
            tempo = float(s.get("bpm") or tempo)
            break

    meta = doc.get("metadata") or {}
    provenance = doc.get("provenance") or {}
    genres = [str(g) for g in (meta.get("genreIds") or [])]
    roles = [str(t.get("role")) for t in tracks]
    sections = [str(r.get("kind")) for r in (timeline.get("regions") or [])]
    phrase_lengths = [
        int((r.get("span") or {}).get("lengthTicks") or 0)
        for r in (timeline.get("regions") or [])
    ]

    pitches = [n["pitch"] for n in notes]
    return {
        "documentId": doc_id,
        "source": str(provenance.get("source") or ""),
        "genres": genres,
        "tempoBpm": tempo,
        "trackCount": len(tracks),
        "noteCount": len(notes),
        "barsApprox": round(bars, 2),
        "noteDensityPerBar": (len(notes) / bars) if bars > 0 else len(notes),
        "phraseLengthsTicks": phrase_lengths,
        "roles": roles,
        "sectionKinds": sections,
        "contentFingerprint": _content_fingerprint(doc),
        "corruptReasons": sorted(set(corrupt)),
        "pitches": pitches,
    }


def validate_corpus(
    documents: list[dict[str, Any]],
    *,
    corpus_id: str,
    created_at: str,
    min_songs: int,
    max_corruption_rate: float,
    max_duplicate_content_rate: float,
    min_pitch_entropy: float,
    min_distinct_pitches: int,
) -> dict[str, Any]:
    stats = [_inspect(d) for d in documents]
    genres: Counter[str] = Counter()
    tempos: list[float] = []
    tempo_hist: Counter[str] = Counter()
    pitch_dist: Counter[int] = Counter()
    track_hist: Counter[int] = Counter()
    roles: Counter[str] = Counter()
    sections: Counter[str] = Counter()
    sources: Counter[str] = Counter()
    densities: list[float] = []
    phrases: list[float] = []
    corrupt_ids: list[str] = []
    corrupt_by_reason: Counter[str] = Counter()

    id_to_fps: dict[str, set[str]] = defaultdict(set)
    fp_to_ids: dict[str, set[str]] = defaultdict(set)

    for s in stats:
        sources[s["source"] or "unknown"] += 1
        tempos.append(float(s["tempoBpm"]))
        tempo_hist[str(int(round(float(s["tempoBpm"]) / 5) * 5))] += 1
        track_hist[int(s["trackCount"])] += 1
        densities.append(float(s["noteDensityPerBar"]))
        phrases.extend(float(x) for x in s["phraseLengthsTicks"])
        for g in s["genres"]:
            genres[g] += 1
        for r in s["roles"]:
            roles[r] += 1
        for k in s["sectionKinds"]:
            sections[k] += 1
        for p in s["pitches"]:
            pitch_dist[int(p)] += 1
        if s["corruptReasons"]:
            corrupt_ids.append(s["documentId"])
            for reason in s["corruptReasons"]:
                corrupt_by_reason[reason] += 1
        id_to_fps[s["documentId"]].add(s["contentFingerprint"])
        fp_to_ids[s["contentFingerprint"]].add(s["documentId"])

    unique_ids = sorted({s["documentId"] for s in stats})
    id_collision_count = len(stats) - len(unique_ids)
    id_content_conflicts = [
        {"documentId": i, "fingerprints": sorted(fps)}
        for i, fps in id_to_fps.items()
        if len(fps) > 1
    ]
    content_groups = [
        {"fingerprint": fp, "documentIds": sorted(ids)}
        for fp, ids in fp_to_ids.items()
        if len(ids) > 1
    ]
    content_dup_docs = sum(len(g["documentIds"]) for g in content_groups)
    content_dup_rate = (content_dup_docs / len(unique_ids)) if unique_ids else 0.0
    corruption_rate = (len(corrupt_ids) / len(stats)) if stats else 0.0
    pitch_entropy = _entropy(pitch_dist)
    distinct_pitches = len(pitch_dist)

    failures: list[str] = []
    if len(unique_ids) < min_songs:
        failures.append(f"too_few_songs:{len(unique_ids)}<{min_songs}")
    if corruption_rate > max_corruption_rate:
        failures.append(f"corruption_rate:{corruption_rate:.4f}>{max_corruption_rate}")
    if content_dup_rate > max_duplicate_content_rate:
        failures.append(
            f"duplicate_content_rate:{content_dup_rate:.4f}>{max_duplicate_content_rate}"
        )
    if id_collision_count > 0:
        failures.append(f"document_id_collisions:{id_collision_count}")
    if id_content_conflicts:
        failures.append(f"document_id_content_conflicts:{len(id_content_conflicts)}")
    if distinct_pitches > 0 and pitch_entropy < min_pitch_entropy:
        failures.append(f"pitch_entropy:{pitch_entropy}<{min_pitch_entropy}")
    if distinct_pitches > 0 and distinct_pitches < min_distinct_pitches:
        failures.append(f"distinct_pitches:{distinct_pitches}<{min_distinct_pitches}")

    report = {
        "corpusId": corpus_id,
        "createdAt": created_at,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "uniqueSongs": len(unique_ids),
        "genres": dict(genres),
        "tempos": {
            "min": min(tempos) if tempos else 0,
            "max": max(tempos) if tempos else 0,
            "mean": round(sum(tempos) / len(tempos), 2) if tempos else 0,
            "histogram": dict(tempo_hist),
        },
        "pitchDistribution": {str(k): v for k, v in sorted(pitch_dist.items())},
        "pitchEntropyBits": pitch_entropy,
        "distinctPitches": distinct_pitches,
        "noteDensity": {
            "meanPerBar": round(sum(densities) / len(densities), 3) if densities else 0,
            "p50": round(_percentile(densities, 50), 3),
            "p90": round(_percentile(densities, 90), 3),
        },
        "phraseLengths": {
            "count": len(phrases),
            "meanTicks": round(sum(phrases) / len(phrases)) if phrases else 0,
            "p50Ticks": round(_percentile(phrases, 50)),
            "p90Ticks": round(_percentile(phrases, 90)),
        },
        "trackCounts": {
            "mean": round(
                sum(k * v for k, v in track_hist.items()) / len(stats), 2
            )
            if stats
            else 0,
            "histogram": {str(k): v for k, v in sorted(track_hist.items())},
        },
        "roles": dict(roles),
        "sections": dict(sections),
        "corruption": {
            "count": len(corrupt_ids),
            "rate": round(corruption_rate, 4),
            "byReason": dict(corrupt_by_reason),
            "documentIds": corrupt_ids,
        },
        "duplicates": {
            "contentGroups": content_groups,
            "contentDuplicateDocCount": content_dup_docs,
            "contentDuplicateRate": round(content_dup_rate, 4),
            "idCollisionCount": id_collision_count,
            "idContentConflicts": id_content_conflicts,
        },
        "sources": dict(sources),
        "thresholds": {
            "minSongs": min_songs,
            "maxCorruptionRate": max_corruption_rate,
            "maxDuplicateContentRate": max_duplicate_content_rate,
            "minPitchEntropy": min_pitch_entropy,
            "minDistinctPitches": min_distinct_pitches,
        },
        "failures": failures,
        "passed": len(failures) == 0,
    }
    return report


def _markdown(report: dict[str, Any]) -> str:
    lines = [
        "# Corpus Validation Report (Python)",
        "",
        f"- corpusId: `{report['corpusId']}`",
        f"- unique songs: {report['uniqueSongs']}",
        f"- **passed: {'YES' if report['passed'] else 'NO'}**",
        "",
        "## Failures",
    ]
    if report["failures"]:
        lines.extend(f"- `{f}`" for f in report["failures"])
    else:
        lines.append("- (none)")
    lines += [
        "",
        "## Sources",
        *(f"- {k}: {v}" for k, v in sorted(report["sources"].items())),
        "",
        "## Genres",
    ]
    genre_items = sorted(report["genres"].items(), key=lambda kv: -kv[1])
    if genre_items:
        lines.extend(f"- {k}: {v}" for k, v in genre_items)
    else:
        lines.append("- (none)")
    lines += [
        "",
        f"## Tempos min/mean/max: {report['tempos']['min']} / {report['tempos']['mean']} / {report['tempos']['max']}",
        f"## Pitch distinct={report['distinctPitches']} entropy={report['pitchEntropyBits']}",
        f"## Note density mean/p50/p90: {report['noteDensity']['meanPerBar']} / {report['noteDensity']['p50']} / {report['noteDensity']['p90']}",
        f"## Phrase lengths count={report['phraseLengths']['count']} mean={report['phraseLengths']['meanTicks']}",
        f"## Track count mean={report['trackCounts']['mean']}",
        f"## Corruption rate={report['corruption']['rate']}",
        f"## Duplicate content rate={report['duplicates']['contentDuplicateRate']}",
        "",
        "Do not densify or train until this report passes.",
        "",
    ]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--corpus-dir", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=None)
    parser.add_argument("--min-songs", type=int, default=MIN_SONGS)
    parser.add_argument("--max-corruption-rate", type=float, default=MAX_CORRUPTION_RATE)
    parser.add_argument(
        "--max-duplicate-content-rate", type=float, default=MAX_DUPLICATE_CONTENT_RATE
    )
    parser.add_argument("--min-pitch-entropy", type=float, default=MIN_PITCH_ENTROPY)
    parser.add_argument("--min-distinct-pitches", type=int, default=MIN_DISTINCT_PITCHES)
    parser.add_argument(
        "--smoke",
        action="store_true",
        help="Use loose thresholds for synthetic fixture corpora",
    )
    args = parser.parse_args()

    documents_dir = args.corpus_dir / "documents"
    if not documents_dir.is_dir():
        print(f"Missing documents/ under {args.corpus_dir}", file=sys.stderr)
        return 2

    docs = []
    for path in sorted(documents_dir.glob("*.json")):
        docs.append(json.loads(path.read_text(encoding="utf-8")))

    manifest_path = args.corpus_dir / "manifest.json"
    corpus_id = "corpus.unknown"
    created_at = "1970-01-01T00:00:00.000Z"
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        corpus_id = str(manifest.get("corpusId") or corpus_id)
        created_at = str(manifest.get("createdAt") or created_at)

    min_songs = 1 if args.smoke else args.min_songs
    min_pitch_entropy = 0.5 if args.smoke else args.min_pitch_entropy
    min_distinct = 1 if args.smoke else args.min_distinct_pitches
    max_dup = 1.0 if args.smoke else args.max_duplicate_content_rate

    report = validate_corpus(
        docs,
        corpus_id=corpus_id,
        created_at=created_at,
        min_songs=min_songs,
        max_corruption_rate=0.0 if args.smoke else args.max_corruption_rate,
        max_duplicate_content_rate=max_dup,
        min_pitch_entropy=min_pitch_entropy,
        min_distinct_pitches=min_distinct,
    )

    out_dir = args.out or (args.corpus_dir / "report")
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "validation.py.json").write_text(
        json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    (out_dir / "REPORT.py.md").write_text(_markdown(report), encoding="utf-8")

    print(f"unique={report['uniqueSongs']} passed={report['passed']}")
    print(f"wrote {out_dir}")
    if not report["passed"]:
        for f in report["failures"]:
            print(f"  - {f}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
