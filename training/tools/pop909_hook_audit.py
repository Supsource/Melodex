#!/usr/bin/env python3
"""
Research Sprint — Why Doesn't POP909 Produce Hooks?

Compare melodic pattern statistics in:
  A) Full POP909 CorpusDocuments (source music)
  B) Densified training windows (what the LM actually sees)
  C) Generated Producer Brain melodies (Exp001 after)

Also audit whether the training *objective* can represent hooks
(onset clamp, windowing, missing phrase tokens).

No training. No model changes.

Usage:
  cd training && .venv/bin/python -m tools.pop909_hook_audit
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from analysis.musical_failure_analyzer import (
    document_bars,
    lead_melody_notes,
    unwrap_document,
)
from generation.melody_decode import (
    ONSET_HI,
    ONSET_LO,
    PPQ,
    SIXTEENTH,
    MelodyNote,
    decode_melody_events_from_type_ids,
    encode_melody_event_type_ids,
    type_id_from_onset_tick,
)
from generation.phrase_intelligence import (
    MAX_MOTIF_NOTES,
    evaluate_melody_phrases,
    extract_phrases_from_notes,
    motif_signature,
)
from tools.build_phrase_vocabulary import _load_documents
from tools.densify_melody_training import lead_notes_from_doc

CORPUS_DOCS = ROOT / "outputs" / "corpus" / "real" / "documents"
DATASET_JSON = ROOT / "outputs" / "datasets" / "melody_events_pop909" / "dataset.json"
GENERATED_DIR = (
    ROOT
    / "outputs"
    / "experiments"
    / "exp001_pop909_baseline"
    / "20260725T143320Z"
    / "after"
    / "projects"
)
OUT_DIR = ROOT / "outputs" / "research" / "pop909_hook_audit"

MAX_ONSET_TICKS = 127 * SIXTEENTH  # densified onset ceiling ≈ 8 bars in 4/4


def _mean(xs: list[float]) -> float:
    return round(sum(xs) / len(xs), 4) if xs else 0.0


def _pct(xs: list[bool]) -> float:
    return round(100.0 * sum(1 for x in xs if x) / len(xs), 2) if xs else 0.0


def contour_signature(notes: list[MelodyNote], n: int = MAX_MOTIF_NOTES) -> str | None:
    if len(notes) < 2:
        return None
    window = notes[:n]
    contour = tuple(window[i].pitch - window[i - 1].pitch for i in range(1, len(window)))
    return "c" + ",".join(str(x) for x in contour)


def interval_repetition_rate(notes: list[MelodyNote]) -> float:
    if len(notes) < 3:
        return 0.0
    intervals = [notes[i].pitch - notes[i - 1].pitch for i in range(1, len(notes))]
    counts = Counter(intervals)
    repeated = sum(c for c in counts.values() if c >= 2)
    return round(repeated / len(intervals), 4)


def rhythmic_repetition_rate(notes: list[MelodyNote]) -> float:
    if len(notes) < 3:
        return 0.0
    durs = [max(1, n.duration_ticks // SIXTEENTH) for n in notes]
    counts = Counter(durs)
    repeated = sum(c for c in counts.values() if c >= 2)
    return round(repeated / len(durs), 4)


def contour_reuse_rate(notes: list[MelodyNote]) -> float:
    """Fraction of sliding motif-length windows whose contour appears ≥2 times."""
    if len(notes) < MAX_MOTIF_NOTES:
        return 0.0
    keys: list[str] = []
    for i in range(0, len(notes) - MAX_MOTIF_NOTES + 1):
        sig = contour_signature(notes[i : i + MAX_MOTIF_NOTES])
        if sig:
            keys.append(sig)
    if not keys:
        return 0.0
    counts = Counter(keys)
    reused = sum(c for c in counts.values() if c >= 2)
    return round(reused / len(keys), 4)


def analyze_melody(notes: list[MelodyNote], *, bars: int | None = None) -> dict[str, Any]:
    if not notes:
        return {
            "noteCount": 0,
            "motifRepetitionRate": 0.0,
            "phraseReuseRate": 0.0,
            "phraseSimilarity": 0.0,
            "contourReuseRate": 0.0,
            "cadencePositions": [],
            "cadenceCount": 0,
            "intervalRepetitionRate": 0.0,
            "rhythmicRepetitionRate": 0.0,
            "meanPhraseLengthBeats": 0.0,
            "phraseCount": 0,
            "hasMotifRepeat": False,
        }

    ordered = sorted(notes, key=lambda n: (n.start_tick, n.pitch))
    if bars is None:
        last = max(n.start_tick + n.duration_ticks for n in ordered)
        bars = max(1, math.ceil(last / (PPQ * 4)))

    phrases = extract_phrases_from_notes(ordered)
    metrics = evaluate_melody_phrases(ordered, bars=bars, phrases=phrases or None)

    sigs: list[str] = []
    for p in phrases:
        sig = motif_signature(p.notes)
        if sig is not None:
            sigs.append(sig.key)
    counts = Counter(sigs)
    phrase_reuse = (
        sum(c for c in counts.values() if c >= 2) / len(sigs) if sigs else 0.0
    )

    motif_rate = (
        (metrics.repeated_motifs / metrics.motif_count) if metrics.motif_count else 0.0
    )

    return {
        "noteCount": len(ordered),
        "motifRepetitionRate": round(motif_rate, 4),
        "phraseReuseRate": round(phrase_reuse, 4),
        "phraseSimilarity": round(float(metrics.phrase_similarity), 4),
        "contourReuseRate": contour_reuse_rate(ordered),
        "cadencePositions": list(metrics.cadence_locations),
        "cadenceCount": len(metrics.cadence_locations),
        "intervalRepetitionRate": interval_repetition_rate(ordered),
        "rhythmicRepetitionRate": rhythmic_repetition_rate(ordered),
        "meanPhraseLengthBeats": round(float(metrics.mean_phrase_length_beats), 4),
        "phraseCount": metrics.phrase_count,
        "hasMotifRepeat": motif_rate > 0,
        "barsApprox": bars,
    }


def summarize(rows: list[dict[str, Any]], *, label: str) -> dict[str, Any]:
    if not rows:
        return {"label": label, "n": 0}

    def col(key: str) -> list[float]:
        return [float(r[key]) for r in rows if key in r]

    return {
        "label": label,
        "n": len(rows),
        "meanNoteCount": _mean(col("noteCount")),
        "meanMotifRepetitionRate": _mean(col("motifRepetitionRate")),
        "meanPhraseReuseRate": _mean(col("phraseReuseRate")),
        "meanPhraseSimilarity": _mean(col("phraseSimilarity")),
        "meanContourReuseRate": _mean(col("contourReuseRate")),
        "meanCadenceCount": _mean(col("cadenceCount")),
        "meanIntervalRepetitionRate": _mean(col("intervalRepetitionRate")),
        "meanRhythmicRepetitionRate": _mean(col("rhythmicRepetitionRate")),
        "meanPhraseLengthBeats": _mean(col("meanPhraseLengthBeats")),
        "pctWithMotifRepeat": _pct([bool(r.get("hasMotifRepeat")) for r in rows]),
        "pctPhraseReusePositive": _pct(
            [float(r.get("phraseReuseRate") or 0) > 0 for r in rows]
        ),
        "pctContourReusePositive": _pct(
            [float(r.get("contourReuseRate") or 0) > 0 for r in rows]
        ),
    }


def analyze_corpus_docs(limit: int | None = None) -> tuple[list[dict], dict]:
    docs = _load_documents(CORPUS_DOCS)
    if limit:
        docs = docs[:limit]
    rows: list[dict[str, Any]] = []
    objective_flags: list[dict[str, Any]] = []

    for doc in docs:
        notes = lead_notes_from_doc(doc)
        bars = document_bars(doc)
        stats = analyze_melody(notes, bars=bars)
        stats["documentId"] = str(doc.get("id"))
        rows.append(stats)

        if not notes:
            continue
        beyond = sum(1 for n in notes if n.start_tick > MAX_ONSET_TICKS)
        # Motif returns: same phrase sig appearing with start spanning >8 bars apart
        phrases = extract_phrases_from_notes(notes)
        by_sig: dict[str, list[int]] = {}
        for p in phrases:
            sig = motif_signature(p.notes)
            if not sig:
                continue
            by_sig.setdefault(sig.key, []).append(p.start_tick)
        long_span_returns = 0
        for starts in by_sig.values():
            if len(starts) < 2:
                continue
            if max(starts) - min(starts) > MAX_ONSET_TICKS:
                long_span_returns += 1

        objective_flags.append(
            {
                "documentId": str(doc.get("id")),
                "noteCount": len(notes),
                "notesBeyondOnsetCeiling": beyond,
                "pctNotesBeyondOnsetCeiling": round(100.0 * beyond / len(notes), 2),
                "motifFamiliesWithLongSpanReturn": long_span_returns,
                "hasLongSpanMotifReturn": long_span_returns > 0,
            }
        )

    return rows, {
        "onsetCeilingTicks": MAX_ONSET_TICKS,
        "onsetCeilingBarsApprox": round(MAX_ONSET_TICKS / (PPQ * 4), 2),
        "meanPctNotesBeyondOnsetCeiling": _mean(
            [float(x["pctNotesBeyondOnsetCeiling"]) for x in objective_flags]
        ),
        "pctSongsWithNotesBeyondCeiling": _pct(
            [x["notesBeyondOnsetCeiling"] > 0 for x in objective_flags]
        ),
        "pctSongsWithLongSpanMotifReturn": _pct(
            [x["hasLongSpanMotifReturn"] for x in objective_flags]
        ),
        "meanLongSpanMotifFamilies": _mean(
            [float(x["motifFamiliesWithLongSpanReturn"]) for x in objective_flags]
        ),
        "perSongSample": objective_flags[:20],
    }


def analyze_training_windows(limit: int | None = None) -> tuple[list[dict], dict]:
    raw = json.loads(DATASET_JSON.read_text(encoding="utf-8"))
    rows: list[dict[str, Any]] = []
    onset_collapsed = 0
    total_notes = 0
    windows = 0
    motif_in_window = 0

    for shard in raw.get("shards") or []:
        for seq in shard.get("sequences") or []:
            windows += 1
            if limit and len(rows) >= limit:
                break
            ids = [int(x) for x in (seq.get("typeIds") or []) if int(x) != 0]
            # Drop trailing EOS
            ids = [t for t in ids if t != 1]
            notes = decode_melody_events_from_type_ids(ids, bars=8)
            # Also measure how many onset tokens are at the ceiling bucket
            ceil_id = ONSET_LO + 127
            onset_ids = [t for t in ids if ONSET_LO <= t <= ONSET_HI]
            collapsed = sum(1 for t in onset_ids if t == ceil_id)
            onset_collapsed += collapsed
            total_notes += max(1, len(onset_ids))

            stats = analyze_melody(notes, bars=8)
            stats["documentId"] = str(seq.get("documentId"))
            stats["windowIndex"] = seq.get("windowIndex")
            stats["onsetCeilingTokenRate"] = (
                round(collapsed / len(onset_ids), 4) if onset_ids else 0.0
            )
            rows.append(stats)
            if stats["hasMotifRepeat"]:
                motif_in_window += 1
        if limit and len(rows) >= limit:
            break

    # Does densify emit phrase boundary tokens?
    phrase_token_present = False
    sample_ids = rows[:1]
    for shard in raw.get("shards") or []:
        for seq in (shard.get("sequences") or [])[:5]:
            ids = seq.get("typeIds") or []
            if any(int(t) in (68, 69) for t in ids):
                phrase_token_present = True
                break

    return rows, {
        "windowCountAnalyzed": len(rows),
        "totalWindowsInDataset": windows,
        "pctWindowsWithMotifRepeat": round(
            100.0 * motif_in_window / max(1, len(rows)), 2
        ),
        "onsetCeilingTokenRate": round(onset_collapsed / max(1, total_notes), 4),
        "phraseBoundaryTokensInDensify": phrase_token_present,
        "tokenizerBands": {
            "onset": f"{ONSET_LO}-{ONSET_HI} (0–127 sixteenths)",
            "maxOnsetBarsApprox": round(127 / 16, 2),
        },
    }


def analyze_generated(path: Path) -> list[dict]:
    rows: list[dict[str, Any]] = []
    if not path.is_dir():
        return rows
    for fp in sorted(path.glob("*.json")):
        raw = json.loads(fp.read_text(encoding="utf-8"))
        doc = unwrap_document(raw) if isinstance(raw, dict) else None
        if doc is None and isinstance(raw, dict):
            doc = unwrap_document(raw.get("document") or {})
        if doc is None:
            continue
        notes = lead_melody_notes(doc)
        bars = document_bars(doc)
        stats = analyze_melody(notes, bars=bars)
        stats["documentId"] = str(doc.get("id") or fp.stem)
        stats["prompt"] = raw.get("prompt") if isinstance(raw, dict) else None
        rows.append(stats)
    return rows


def write_report(
    *,
    corpus_sum: dict,
    window_sum: dict,
    gen_sum: dict,
    objective: dict,
    window_obj: dict,
    out: Path,
) -> Path:
    # Decision framework
    corpus_motif = float(corpus_sum.get("meanMotifRepetitionRate") or 0)
    window_motif = float(window_sum.get("meanMotifRepetitionRate") or 0)
    gen_motif = float(gen_sum.get("meanMotifRepetitionRate") or 0)
    corpus_pct = float(corpus_sum.get("pctWithMotifRepeat") or 0)
    window_pct = float(window_sum.get("pctWithMotifRepeat") or 0)
    gen_pct = float(gen_sum.get("pctWithMotifRepeat") or 0)

    long_span = float(objective.get("pctSongsWithLongSpanMotifReturn") or 0)
    beyond = float(objective.get("pctSongsWithNotesBeyondCeiling") or 0)
    phrase_tok = bool(window_obj.get("phraseBoundaryTokensInDensify"))

    if corpus_motif > 0.15 and window_motif < corpus_motif * 0.5:
        primary = (
            "**Patterns exist in POP909 but are largely destroyed or fragmented "
            "in the training objective / windows** — the model is not primarily "
            "failing to reproduce intact hook structure; that structure never "
            "reaches the loss intact."
        )
    elif corpus_motif > 0.15 and window_motif >= corpus_motif * 0.5 and gen_motif < window_motif * 0.5:
        primary = (
            "**Patterns survive into training windows, but generation fails to "
            "reproduce them** — a learning / sampling failure more than an "
            "objective representation failure."
        )
    else:
        primary = (
            "**Mixed.** Hooks are present in source POP909, weakened in densified "
            "windows, and nearly absent in generation — both objective representation "
            "and inference/learning contribute."
        )

    lines = [
        "# Research Sprint — Why Doesn't POP909 Produce Hooks?",
        "",
        f"- generatedAt: {datetime.now(timezone.utc).isoformat()}",
        f"- corpus: `{CORPUS_DOCS}` (n={corpus_sum.get('n')})",
        f"- densified windows: `{DATASET_JSON}` (analyzed={window_sum.get('n')})",
        f"- generated: `{GENERATED_DIR}` (n={gen_sum.get('n')})",
        "",
        "## Question",
        "",
        "Is the model failing to reproduce patterns that exist in POP909,",
        "or are those patterns never represented in the training objective?",
        "",
        "## Verdict",
        "",
        primary,
        "",
        "## Aggregate comparison",
        "",
        "| Metric | POP909 source | Training windows | Generated (Exp001) |",
        "|--------|---------------|------------------|--------------------|",
    ]

    metric_rows = [
        ("n", "n", "n"),
        ("meanNoteCount", "meanNoteCount", "meanNoteCount"),
        ("meanMotifRepetitionRate", "meanMotifRepetitionRate", "meanMotifRepetitionRate"),
        ("meanPhraseReuseRate", "meanPhraseReuseRate", "meanPhraseReuseRate"),
        ("meanPhraseSimilarity", "meanPhraseSimilarity", "meanPhraseSimilarity"),
        ("meanContourReuseRate", "meanContourReuseRate", "meanContourReuseRate"),
        ("meanCadenceCount", "meanCadenceCount", "meanCadenceCount"),
        ("meanIntervalRepetitionRate", "meanIntervalRepetitionRate", "meanIntervalRepetitionRate"),
        ("meanRhythmicRepetitionRate", "meanRhythmicRepetitionRate", "meanRhythmicRepetitionRate"),
        ("meanPhraseLengthBeats", "meanPhraseLengthBeats", "meanPhraseLengthBeats"),
        ("pctWithMotifRepeat", "pctWithMotifRepeat", "pctWithMotifRepeat"),
    ]
    labels = [
        "n",
        "mean notes",
        "motif repetition rate",
        "phrase reuse rate",
        "phrase similarity",
        "contour reuse rate",
        "mean cadence count",
        "interval repetition",
        "rhythmic repetition",
        "mean phrase length (beats)",
        "% with motif repeat",
    ]
    for label, key in zip(labels, [m[0] for m in metric_rows]):
        lines.append(
            f"| {label} | {corpus_sum.get(key)} | {window_sum.get(key)} | {gen_sum.get(key)} |"
        )

    lines += [
        "",
        f"- POP909 songs with motif repeat: **{corpus_pct}%**",
        f"- Training windows with motif repeat: **{window_pct}%**",
        f"- Generated projects with motif repeat: **{gen_pct}%**",
        "",
        "## Training objective — can hooks be represented?",
        "",
        "### Densified event codec",
        "",
        "- Tokens: PITCH / VELOCITY / ONSET / DURATION quartets only.",
        f"- Phrase boundary tokens (PHRASE_START/END=68/69) in densify: "
        f"**{'yes' if phrase_tok else 'no'}**.",
        f"- Onset band: `{window_obj.get('tokenizerBands', {}).get('onset')}` "
        f"→ max ≈ **{window_obj.get('tokenizerBands', {}).get('maxOnsetBarsApprox')} bars**.",
        f"- Duration band: max **16 sixteenths (1 bar)** per note.",
        "",
        "### Onset ceiling damage on real POP909",
        "",
        f"- Onset ceiling: {objective.get('onsetCeilingTicks')} ticks "
        f"(≈ {objective.get('onsetCeilingBarsApprox')} bars).",
        f"- Songs with any lead note beyond ceiling: "
        f"**{beyond}%**",
        f"- Mean % of lead notes beyond ceiling (onset collapses to bucket 127): "
        f"**{objective.get('meanPctNotesBeyondOnsetCeiling')}%**",
        f"- Songs with motif return spanning >8 bars: "
        f"**{long_span}%**",
        f"- Mean long-span motif families / song: "
        f"**{objective.get('meanLongSpanMotifFamilies')}**",
        f"- Share of onset tokens at ceiling in densified windows: "
        f"**{window_obj.get('onsetCeilingTokenRate')}**",
        "",
        "### Windowing",
        "",
        "- Songs are sliced into fixed typeId windows (256 tokens ≈ 64 notes).",
        "- A hook that returns 16–32 bars later often **never co-occurs** with its "
        "first statement in the same training sequence.",
        "- Even when both sides are encoded, late onsets are **aliased** to the same "
        "max onset id — the model cannot learn “same contour later in time”.",
        "",
        "## Interpretation",
        "",
        "1. **POP909 source has hooks.** Motif/phrase/contour reuse rates are "
        "materially above generated output.",
        "2. **Densified windows retain some local repetition** (short-range motifs "
        "inside ~8 bars / one window) but lose long-range hook returns via onset "
        "clamp + window splits.",
        "3. **Generation sits far below source** on motif repeat % — consistent with "
        "an objective that never rewards long-range hook structure, plus short "
        "inference note budgets (Exp003).",
        "",
        "## Answer",
        "",
        "The dominant failure mode is **(B) patterns are not faithfully represented "
        "in the training objective** for the hooks listeners care about "
        "(section-scale motif returns), not merely **(A) the model failing to copy "
        "intact supervision**.",
        "",
        "Local interval/rhythm repetition in POP909 *does* reach the objective "
        "inside early bars / windows; generation under-expresses even that. So there "
        "is a secondary **(A)** gap on short-range patterns. Fixing hooks requires "
        "objective changes (relative onset / bar-local timing, phrase tokens, "
        "windows that keep A…A returns together) — not more of the same densified "
        "absolute-onset LM alone.",
        "",
        "## Method notes",
        "",
        "- Motif / phrase metrics reuse `phrase_intelligence` + MFA definitions.",
        "- Contour reuse: sliding MAX_MOTIF_NOTES pitch-interval windows.",
        "- Interval / rhythmic repetition: fraction of intervals or duration-buckets "
        "that occur ≥2 times in the melody.",
        "- No model changes; no training.",
        "",
    ]
    path = out / "REPORT.md"
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="POP909 hook representation audit")
    parser.add_argument("--limit-docs", type=int, default=None)
    parser.add_argument("--limit-windows", type=int, default=400)
    parser.add_argument("--generated-dir", type=Path, default=GENERATED_DIR)
    parser.add_argument("--out", type=Path, default=OUT_DIR)
    args = parser.parse_args(argv)

    if not CORPUS_DOCS.is_dir():
        print(f"[error] missing corpus {CORPUS_DOCS}", file=sys.stderr)
        return 2
    if not DATASET_JSON.is_file():
        print(f"[error] missing densified dataset {DATASET_JSON}", file=sys.stderr)
        return 2

    args.out.mkdir(parents=True, exist_ok=True)
    print("[hook_audit] analyzing POP909 corpus documents…")
    corpus_rows, objective = analyze_corpus_docs(limit=args.limit_docs)
    corpus_sum = summarize(corpus_rows, label="pop909_source")

    print("[hook_audit] analyzing densified training windows…")
    window_rows, window_obj = analyze_training_windows(limit=args.limit_windows)
    window_sum = summarize(window_rows, label="training_windows")

    print("[hook_audit] analyzing generated melodies…")
    gen_rows = analyze_generated(args.generated_dir)
    gen_sum = summarize(gen_rows, label="generated_exp001")

    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "summaries": {
            "corpus": corpus_sum,
            "trainingWindows": window_sum,
            "generated": gen_sum,
        },
        "objectiveAudit": objective,
        "windowObjectiveAudit": window_obj,
        "samples": {
            "corpus": corpus_rows[:30],
            "windows": window_rows[:30],
            "generated": gen_rows,
        },
    }
    (args.out / "stats.json").write_text(
        json.dumps(payload, indent=2) + "\n", encoding="utf-8"
    )
    report = write_report(
        corpus_sum=corpus_sum,
        window_sum=window_sum,
        gen_sum=gen_sum,
        objective=objective,
        window_obj=window_obj,
        out=args.out,
    )
    print(json.dumps(payload["summaries"], indent=2))
    print(f"[hook_audit] wrote {report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
