#!/usr/bin/env python3
"""
Phase 2 — densify lead notes from CorpusDocument JSON into melody-event typeId shards
for Project Foundation training (POP909-style or any lead MIDI corpus).

Usage:
  python -m tools.densify_melody_training \\
    --input path/to/corpus_docs \\
    --out outputs/datasets/melody_events/dataset.json
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.melody_decode import (
    MelodyNote,
    encode_melody_event_type_ids,
)
from generation.phrase_intelligence import extract_phrases_from_corpus_document
from tools.build_phrase_vocabulary import _load_documents


def lead_notes_from_doc(doc: dict) -> list[MelodyNote]:
    phrases = extract_phrases_from_corpus_document(doc)
    notes: list[MelodyNote] = []
    for p in phrases:
        notes.extend(list(p.notes))
    if notes:
        return notes
    # Fallback: any lead-like clip notes
    from analysis.musical_failure_analyzer import lead_melody_notes

    return lead_melody_notes(doc)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Densify melody events for PFM training")
    parser.add_argument("--input", "-i", type=Path, required=True)
    parser.add_argument("--out", "-o", type=Path, required=True)
    parser.add_argument("--max-length", type=int, default=256)
    args = parser.parse_args(argv)

    docs = _load_documents(args.input)
    if not docs:
        print("[error] no documents", file=sys.stderr)
        return 1

    train_seqs = []
    val_seqs = []
    for i, doc in enumerate(docs):
        notes = lead_notes_from_doc(doc)
        if len(notes) < 4:
            continue
        ids = encode_melody_event_type_ids(notes)
        if not ids or ids[-1] != 1:
            ids = ids + [1]
        valid = min(len(ids), args.max_length)
        padded = ids[: args.max_length] + [0] * max(0, args.max_length - valid)
        entry = {
            "documentId": str(doc.get("id") or f"doc.{i}"),
            "windowIndex": 0,
            "typeIds": padded,
            "payloads": [None] * len(padded),
            "validTokenCount": valid,
        }
        (val_seqs if i % 5 == 0 else train_seqs).append(entry)

    if not train_seqs:
        train_seqs = list(val_seqs)
    if not val_seqs:
        val_seqs = train_seqs[:1]

    artifact = {
        "manifest": {
            "schemaVersion": "1.0.0",
            "datasetId": "melody_events.densified",
            "createdAt": datetime.now(timezone.utc).isoformat(),
            "tokenizerVersion": "1.0.0",
            "corpusSchemaVersion": "1.0.0",
            "vocabularyVersion": "1.0.0",
            "knowledgeCatalogVersion": "2.0.0",
            "datasetBuilderVersion": "tools.densify_melody_training",
            "sourceDatasets": [str(args.input)],
            "packing": {
                "mode": "document",
                "contextLength": args.max_length,
                "insertEos": True,
                "padId": 0,
                "overflow": "truncate",
            },
            "split": {"mode": "metadata", "defaultSplit": "train"},
            "shardSizeSequences": 128,
            "shardIds": ["train-00000", "validation-00000"],
            "statistics": {
                "documentCount": len(docs),
                "sequenceCount": len(train_seqs) + len(val_seqs),
                "tokenCount": sum(s["validTokenCount"] for s in train_seqs + val_seqs),
            },
        },
        "vocabularyManifest": {
            "vocabularyVersion": "1.0.0",
            "tokenizerVersion": "1.0.0",
            "padId": 0,
            "eosId": 1,
            "unkId": 2,
            "vocabSizeHint": 512,
        },
        "shards": [
            {
                "id": "train-00000",
                "split": "train",
                "index": 0,
                "sequenceCount": len(train_seqs),
                "tokenCount": sum(s["validTokenCount"] for s in train_seqs),
                "sequences": train_seqs,
            },
            {
                "id": "validation-00000",
                "split": "validation",
                "index": 0,
                "sequenceCount": len(val_seqs),
                "tokenCount": sum(s["validTokenCount"] for s in val_seqs),
                "sequences": val_seqs,
            },
        ],
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(artifact, indent=2) + "\n", encoding="utf-8")
    print(f"[densify] train={len(train_seqs)} val={len(val_seqs)} → {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
