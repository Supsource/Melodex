#!/usr/bin/env python3
"""
Phase 2 — densify lead notes from CorpusDocument JSON into compound word steps
for PFM v2 training.

Parallel to tools.densify_melody_training (v1). Does NOT replace it.

Usage:
  python -m tools.densify_compound_word \\
    --input path/to/corpus_docs \\
    --out outputs/datasets/compound_word/dataset.json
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

from generation.compound_word import (
    EOS_STEP,
    EVENT_NOTE,
    FIELD_VOCAB_SIZES,
    NUM_FIELDS,
    PAD_STEP,
    encode_compound_steps,
)
from generation.melody_decode import MelodyNote
from generation.phrase_intelligence import extract_phrases_from_corpus_document
from tools.build_phrase_vocabulary import _load_documents

TOKENIZER_VERSION = "2.0.0-cp"
REPRESENTATION = "compound_word"


def lead_notes_from_doc(doc: dict) -> list[MelodyNote]:
    """Extract lead melody notes from a CorpusDocument (same logic as v1)."""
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
    """Same split logic as v1 densify."""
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


def _window_compound_steps(
    steps: list[list[int]],
    *,
    max_length: int,
    stride: int,
) -> list[tuple[int, list[list[int]], int]]:
    """
    Return list of (window_index, padded_steps, valid_step_count).

    Each step is a 5-element list. Padding uses PAD_STEP [0,0,0,0,0].
    EOS is appended as [1,0,0,0,0].
    """
    if not steps:
        return []

    # Ensure EOS at end
    if steps[-1] != EOS_STEP:
        steps = steps + [EOS_STEP]

    windows: list[tuple[int, list[list[int]], int]] = []
    if len(steps) <= max_length:
        valid = len(steps)
        padded = steps + [list(PAD_STEP)] * (max_length - valid)
        windows.append((0, padded, valid))
        return windows

    # Sliding windows
    start = 0
    w_i = 0
    while start < len(steps):
        chunk = steps[start : start + max_length]
        # Append EOS if truncated
        if len(chunk) == max_length and chunk[-1] != EOS_STEP:
            chunk = chunk[:-1] + [list(EOS_STEP)]
        valid = len(chunk)
        padded = chunk + [list(PAD_STEP)] * (max_length - valid)
        windows.append((w_i, padded, valid))
        w_i += 1
        if start + max_length >= len(steps):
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
        notes = lead_notes_from_doc(doc)
        h.update(str(len(notes)).encode("utf-8"))
        if notes:
            h.update(f"{notes[0].pitch}:{notes[-1].pitch}".encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()


def densify_compound_word(
    docs: list[dict],
    *,
    max_length: int = 256,
    stride: int | None = None,
    dataset_id: str = "compound_word.densified",
    source_path: str = "",
) -> dict:
    """
    Convert CorpusDocuments into compound word training sequences.

    Each sequence is [max_length, 5] — one step per note.
    256 steps = 256 notes (vs. 64 notes in v1).
    """
    stride = stride if stride is not None else max(64, max_length // 2)
    train_seqs: list[dict] = []
    val_seqs: list[dict] = []
    skipped = 0
    total_notes = 0
    total_bars = 0

    for i, doc in enumerate(docs):
        notes = lead_notes_from_doc(doc)
        if len(notes) < 4:
            skipped += 1
            continue
        steps = encode_compound_steps(notes)
        total_notes += len(steps)
        # Estimate bars from last note's start_tick
        if notes:
            last_tick = max(n.start_tick for n in notes)
            total_bars += (last_tick // (480 * 4)) + 1

        split = _infer_split(doc, i)
        for w_i, padded, valid in _window_compound_steps(
            steps, max_length=max_length, stride=stride
        ):
            base_id = str(doc.get("id") or f"doc.{i}")
            # Flatten steps to [max_length * 5] for storage,
            # but mark as compound_word representation
            flat_type_ids = []
            flat_payloads = []
            for step in padded:
                flat_type_ids.extend(step)
                flat_payloads.extend([None] * NUM_FIELDS)

            entry = {
                "documentId": f"{base_id}::w{w_i}",
                "sourceDocumentId": base_id,
                "windowIndex": w_i,
                "typeIds": flat_type_ids,
                "payloads": flat_payloads,
                "validTokenCount": valid,  # number of valid STEPS (not flat tokens)
            }
            (val_seqs if split == "validation" else train_seqs).append(entry)

    if not train_seqs:
        train_seqs = list(val_seqs)
    if not val_seqs:
        val_seqs = train_seqs[: max(1, len(train_seqs) // 5)] or train_seqs[:1]

    c_hash = corpus_hash_from_docs(docs)
    n_docs = len(docs) - skipped

    artifact = {
        "manifest": {
            "schemaVersion": "1.0.0",
            "datasetId": dataset_id,
            "createdAt": datetime.now(timezone.utc).isoformat(),
            "tokenizerVersion": TOKENIZER_VERSION,
            "corpusSchemaVersion": "1.0.0",
            "vocabularyVersion": "1.0.0",
            "knowledgeCatalogVersion": "2.0.0",
            "datasetBuilderVersion": "tools.densify_compound_word",
            "representation": REPRESENTATION,
            "sourceDatasets": [source_path] if source_path else [],
            "corpusHash": c_hash,
            "packing": {
                "mode": "windowed",
                "contextLength": max_length,
                "stride": stride,
                "insertEos": True,
                "padId": 0,
                "overflow": "window",
                "fieldsPerStep": NUM_FIELDS,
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
                "averageNotesPerSequence": round(
                    total_notes / max(1, n_docs), 1
                ),
                "averageBarsPerSequence": round(
                    total_bars / max(1, n_docs), 1
                ),
                "compressionVsV1": "4x (1 step/note vs 4 tokens/note)",
            },
        },
        "vocabularyManifest": {
            "vocabularyVersion": "1.0.0",
            "tokenizerVersion": TOKENIZER_VERSION,
            "padId": 0,
            "eosId": 1,
            "unkId": 2,
            "vocabSizeHint": max(FIELD_VOCAB_SIZES),
            "representation": REPRESENTATION,
            "fieldVocabSizes": FIELD_VOCAB_SIZES,
            "fieldsPerStep": NUM_FIELDS,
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
    parser = argparse.ArgumentParser(
        description="Densify corpus into PFM v2 compound word training data"
    )
    parser.add_argument("--input", "-i", type=Path, required=True)
    parser.add_argument("--out", "-o", type=Path, required=True)
    parser.add_argument("--max-length", type=int, default=256)
    parser.add_argument("--stride", type=int, default=None)
    parser.add_argument("--dataset-id", default="compound_word.densified")
    args = parser.parse_args(argv)

    docs = _load_documents(args.input)
    if not docs:
        print("[error] no documents", file=sys.stderr)
        return 1

    artifact = densify_compound_word(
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
        f"[densify-cp] train={artifact['shards'][0]['sequenceCount']} "
        f"val={artifact['shards'][1]['sequenceCount']} "
        f"docs={stats['documentCount']} skipped={stats['skippedDocuments']} "
        f"avgNotes/seq={stats['averageNotesPerSequence']} "
        f"avgBars/seq={stats['averageBarsPerSequence']} "
        f"compression={stats['compressionVsV1']} "
        f"→ {args.out}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
