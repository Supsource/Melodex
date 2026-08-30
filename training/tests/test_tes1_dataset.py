"""TES-1 dataset + decoded metrics."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from datasets.tes1_dataset import build_tes1_shards, song_level_split
from evaluation.metrics.decoded import document_music_metrics, tes1_role_metrics
from generation.tes1 import encode_tes1_document
from generation.melody_decode import MelodyNote


def test_song_level_split_stable() -> None:
    a = song_level_split("doc.synthetic.tansen.00001")
    b = song_level_split("doc.synthetic.tansen.00001")
    assert a == b
    assert a in {"train", "validation", "test"}


def test_build_shards_synthetic_only(tmp_path: Path) -> None:
    manifest = build_tes1_shards(out_dir=tmp_path, n_synthetic=12, max_length=64)
    assert manifest["documentCount"] == 12
    assert (tmp_path / "train.json").is_file()
    assert (tmp_path / "manifest.json").is_file()


def test_blocked_extra_documents_skipped(tmp_path: Path) -> None:
    blocked = {
        "id": "doc.pop909.x",
        "provenance": {"source": "dataset.pop909"},
        "tracks": [],
        "clips": [],
        "timeline": {"ppq": 480, "lengthTicks": 1920 * 8},
    }
    manifest = build_tes1_shards(
        out_dir=tmp_path,
        n_synthetic=4,
        extra_documents=[blocked],
        max_length=64,
    )
    assert manifest["documentCount"] == 4


def test_synthetic_cap_when_human_present(tmp_path: Path) -> None:
    human_docs = []
    for i in range(10):
        human_docs.append(
            {
                "id": f"doc.generated.{i:03d}",
                "provenance": {"source": "generated"},
                "tracks": [{"id": "t1", "role": "melody", "name": "Lead"}],
                "clips": [
                    {
                        "trackId": "t1",
                        "startTick": 0,
                        "content": {
                            "kind": "midi",
                            "notes": [
                                {
                                    "pitch": 60 + i,
                                    "velocity": 80,
                                    "startTick": 0,
                                    "durationTicks": 120,
                                }
                            ],
                        },
                    }
                ],
                "timeline": {"ppq": 480, "lengthTicks": 1920 * 8},
            }
        )
    manifest = build_tes1_shards(
        out_dir=tmp_path,
        n_synthetic=40,
        extra_documents=human_docs,
        max_length=64,
    )
    # 10 human + floor(10 * 0.3 / 0.7) = 4 synthetic
    assert manifest["documentCount"] == 14


def test_diverse_synthetic_not_amfcg_fingerprint() -> None:
    from datasets.tes1_dataset import make_synthetic_example

    keys = set()
    progs = set()
    amfcg = 0
    n = 80
    for i in range(n):
        ex = make_synthetic_example(i)
        plan = ex["plan"]
        keys.add(plan["key"])
        prog = tuple(plan["harmony"]["progression"])
        progs.add(prog)
        if list(prog) == ["Am", "F", "C", "G"]:
            amfcg += 1
        assert ex["source"] == "first_party.synthetic"
        assert plan.get("meter") == "4/4"
    assert len(keys) >= 8
    assert len(progs) >= 8
    assert amfcg / n < 0.15


def test_synthetic_writer_rests_intervals_chord_density() -> None:
    from datasets.tes1_dataset import make_synthetic_example
    from generation.tes1 import EVENT_REST, notes_by_role

    n = 80
    rest_counts = []
    leaps = 0
    intervals = 0
    chord_notes = []
    for i in range(n):
        ex = make_synthetic_example(i)
        steps = ex["steps"]
        rest_counts.append(sum(1 for s in steps if s[0] == EVENT_REST))
        by = notes_by_role(steps)
        mel = by.get("melody") or []
        pitches = [m.pitch for m in mel]
        for a, b in zip(pitches, pitches[1:]):
            intervals += 1
            if abs(b - a) >= 7:
                leaps += 1
        chord_notes.append(len(by.get("chords") or []))
    assert sum(rest_counts) / n >= 2.0
    assert leaps / max(1, intervals) <= 0.25
    assert sum(chord_notes) / n <= 45


def test_decoded_metrics_nonzero() -> None:
    steps = encode_tes1_document(
        melody=[MelodyNote(60, 80, 0, 120), MelodyNote(64, 80, 240, 120)],
        bass=[MelodyNote(36, 90, 0, 480)],
        include_prefix=False,
    )
    m = tes1_role_metrics(steps)
    assert m["melody"]["noteCount"] == 2
    assert m["bass"]["noteCount"] == 1
    doc = {
        "tracks": [{}, {}],
        "clips": [
            {
                "content": {
                    "kind": "midi",
                    "notes": [{"pitch": 60, "startTick": 0, "durationTicks": 120, "velocity": 80}],
                }
            }
        ],
        "timeline": {"ppq": 480, "lengthTicks": 1920 * 4},
    }
    dm = document_music_metrics(doc)
    assert dm["noteCount"] == 1
    assert dm["trackCount"] == 2
