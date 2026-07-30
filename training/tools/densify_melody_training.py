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
import hashlib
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

TOKENIZER_VERSION = "2.0.0-relative-onset"
VOCAB_SIZE_HINT = 512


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


def _infer_split(doc: dict, index: int) -> str:
    """Prefer POP909 / corpus provenance split tags; else deterministic fold."""
    prov = doc.get("provenance") or {}
    hist = prov.get("transformHistory") or []
    for step in hist:
        if not isinstance(step, dict):
            continue
        params = step.get("params") or {}
        split = params.get("split")
        if split in ("train", "validation", "test"):
            return "validation" if split == "test" else split
    tags = (doc.get("metadata") or {}).get("tags") or []
    for t in tags:
        s = str(t).lower()
        if s in ("train", "validation", "val", "test"):
            return "validation" if s in ("val", "test") else s
    return "validation" if index % 5 == 0 else "train"


def _window_type_ids(
    ids: list[int],
    *,
    max_length: int,
    stride: int,
) -> list[tuple[int, list[int], int]]:
    """
    Return list of (window_index, padded_ids, valid_token_count).
    Always includes at least the prefix window.
    """
    if not ids:
        return []
    if ids[-1] != 1:
        ids = ids + [1]

    windows: list[tuple[int, list[int], int]] = []
    if len(ids) <= max_length:
        valid = len(ids)
        padded = ids + [0] * (max_length - valid)
        windows.append((0, padded, valid))
        return windows

    # Sliding windows over long songs (note-event tokens come in quartets ≈ 4)
    start = 0
    w_i = 0
    while start < len(ids):
        chunk = ids[start : start + max_length]
        # Prefer ending on EOS when truncating mid-stream
        if len(chunk) == max_length and chunk[-1] != 1 and 1 not in chunk[-4:]:
            # keep room for EOS
            chunk = chunk[:-1] + [1]
        valid = len(chunk)
        padded = chunk + [0] * (max_length - valid)
        windows.append((w_i, padded, valid))
        w_i += 1
        if start + max_length >= len(ids):
            break
        start += max(1, stride)

    return windows


def corpus_hash_from_docs(docs: list[dict]) -> str:
    """Stable hash over document ids + content fingerprint material."""
    h = hashlib.sha256()
    for doc in sorted(docs, key=lambda d: str(d.get("id") or "")):
        doc_id = str(doc.get("id") or "")
        h.update(doc_id.encode("utf-8"))
        h.update(b"\0")
        # Include note count + first/last pitch as lightweight content seal
        notes = lead_notes_from_doc(doc)
        h.update(str(len(notes)).encode("utf-8"))
        if notes:
            h.update(f"{notes[0].pitch}:{notes[-1].pitch}".encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()


def densify_documents(
    docs: list[dict],
    *,
    max_length: int = 256,
    stride: int | None = None,
    dataset_id: str = "melody_events.densified",
    source_path: str = "",
) -> dict:
    stride = stride if stride is not None else max(64, max_length // 2)
    train_seqs: list[dict] = []
    val_seqs: list[dict] = []
    skipped = 0

    for i, doc in enumerate(docs):
        notes = lead_notes_from_doc(doc)
        if len(notes) < 4:
            skipped += 1
            continue
        ids = encode_melody_event_type_ids(notes)
        split = _infer_split(doc, i)
        for w_i, padded, valid in _window_type_ids(
            ids, max_length=max_length, stride=stride
        ):
            base_id = str(doc.get("id") or f"doc.{i}")
            # Unique id per window so dataset gate does not treat windows as ID reuse
            entry = {
                "documentId": f"{base_id}::w{w_i}",
                "sourceDocumentId": base_id,
                "windowIndex": w_i,
                "typeIds": padded,
                "payloads": [None] * len(padded),
                "validTokenCount": valid,
            }
            (val_seqs if split == "validation" else train_seqs).append(entry)

    if not train_seqs:
        train_seqs = list(val_seqs)
    if not val_seqs:
        val_seqs = train_seqs[: max(1, len(train_seqs) // 5)] or train_seqs[:1]

    c_hash = corpus_hash_from_docs(docs)
    artifact = {
        "manifest": {
            "schemaVersion": "1.0.0",
            "datasetId": dataset_id,
            "createdAt": datetime.now(timezone.utc).isoformat(),
            "tokenizerVersion": TOKENIZER_VERSION,
            "corpusSchemaVersion": "1.0.0",
            "vocabularyVersion": "1.0.0",
            "knowledgeCatalogVersion": "2.0.0",
            "datasetBuilderVersion": "tools.densify_melody_training",
            "sourceDatasets": [source_path] if source_path else [],
            "corpusHash": c_hash,
            "packing": {
                "mode": "windowed",
                "contextLength": max_length,
                "stride": stride,
                "insertEos": True,
                "padId": 0,
                "overflow": "window",
                "onsetEncoding": "delta",
            },
            "split": {"mode": "metadata", "defaultSplit": "train"},
            "shardSizeSequences": 128,
            "shardIds": ["train-00000", "validation-00000"],
            "statistics": {
                "documentCount": len(docs),
                "skippedDocuments": skipped,
                "sequenceCount": len(train_seqs) + len(val_seqs),
                "tokenCount": sum(
                    s["validTokenCount"] for s in train_seqs + val_seqs
                ),
            },
        },
        "vocabularyManifest": {
            "vocabularyVersion": "1.0.0",
            "tokenizerVersion": TOKENIZER_VERSION,
            "padId": 0,
            "eosId": 1,
            "unkId": 2,
            "vocabSizeHint": VOCAB_SIZE_HINT,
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
    return artifact


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Densify melody events for PFM training")
    parser.add_argument("--input", "-i", type=Path, required=True)
    parser.add_argument("--out", "-o", type=Path, required=True)
    parser.add_argument("--max-length", type=int, default=256)
    parser.add_argument(
        "--stride",
        type=int,
        default=None,
        help="Sliding window stride in tokens (default: max_length/2)",
    )
    parser.add_argument(
        "--dataset-id",
        default="melody_events.densified",
    )
    args = parser.parse_args(argv)

    docs = _load_documents(args.input)
    if not docs:
        print("[error] no documents", file=sys.stderr)
        return 1

    artifact = densify_documents(
        docs,
        max_length=args.max_length,
        stride=args.stride,
        dataset_id=args.dataset_id,
        source_path=str(args.input),
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(artifact, indent=2) + "\n", encoding="utf-8")
    stats = artifact["manifest"]["statistics"]
    print(
        f"[densify] train={artifact['shards'][0]['sequenceCount']} "
        f"val={artifact['shards'][1]['sequenceCount']} "
        f"docs={stats['documentCount']} skipped={stats['skippedDocuments']} "
        f"corpusHash={artifact['manifest']['corpusHash'][:12]}… → {args.out}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
