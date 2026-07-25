"""Tests for Musical Failure Analyzer (read-only)."""

from __future__ import annotations

import csv
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from analysis.musical_failure_analyzer import (
    CSV_COLUMNS,
    analyze_document,
    analysis_to_flat_row,
    summarize_failure_patterns,
    write_analyses_csv,
)
from generation.assemble import assemble_corpus_document
from generation.melody_decode import MelodyNote, encode_melody_event_type_ids
from generation.structured_request import StructuredGenerationRequest


def _sample_doc() -> dict:
    req = StructuredGenerationRequest(
        genre="lofi",
        mood="chill",
        bars=8,
        key="A minor",
        energy=0.4,
        prompt="analyzer fixture",
    )
    plan = {
        "genre": "lofi",
        "bars": 8,
        "structure": [{"section": "verse", "bars": 8}],
        "harmony": {"progression": ["Am", "Dm", "G", "C"], "rhythmPattern": "x"},
        "tracks": [
            {"type": "drums"},
            {"type": "bass"},
            {"type": "chords"},
            {"type": "pads"},
            {"type": "melody"},
        ],
    }
    seed = [
        MelodyNote(69, 80, 0, 240),
        MelodyNote(72, 82, 480, 240),
        MelodyNote(76, 78, 960, 480),
        MelodyNote(74, 75, 1920, 240),
        MelodyNote(72, 70, 2400, 240),
        MelodyNote(69, 68, 2880, 480),
        MelodyNote(69, 80, 3840, 240),
        MelodyNote(72, 82, 4320, 240),
        MelodyNote(76, 78, 4800, 480),
    ]
    return assemble_corpus_document(
        req,
        production_plan=plan,
        melody_type_ids=encode_melody_event_type_ids(seed),
    )


def test_analyze_document_core_fields():
    doc = _sample_doc()
    analysis = analyze_document(doc, project_id="test.doc", meta={"prompt": "fixture"})
    row = analysis_to_flat_row(analysis)
    assert row["projectId"] == "test.doc"
    assert row["bars"] == 8
    assert row["leadNoteCount"] >= 6
    assert "motifRepetitionRate" in row
    assert "rhythmicEntropyIoi" in row
    assert "intervalHistogram" in row
    assert "contour" in row
    assert row["activeBars"] >= 1
    assert "trackActivity" in row
    assert row["harmonicChangeCount"] >= 1
    assert row["clipCount"] >= 1
    assert "failureFlags" in row


def test_csv_export_roundtrip(tmp_path: Path):
    doc = _sample_doc()
    rows = [
        analysis_to_flat_row(
            analyze_document(doc, project_id="a", meta={"prompt": "a"})
        ),
        analysis_to_flat_row(
            analyze_document(doc, project_id="b", meta={"prompt": "b"})
        ),
    ]
    out = tmp_path / "metrics.csv"
    write_analyses_csv(rows, out)
    with out.open(encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        assert reader.fieldnames == CSV_COLUMNS
        loaded = list(reader)
    assert len(loaded) == 2
    assert loaded[0]["projectId"] == "a"
    assert float(loaded[0]["noteDensityPerBar"]) > 0

    patterns = summarize_failure_patterns(rows)
    assert patterns
    assert "flag" in patterns[0]
