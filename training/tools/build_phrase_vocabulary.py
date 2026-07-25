#!/usr/bin/env python3
"""
Build a phrase vocabulary from CorpusDocument JSON files or directories.

Usage:
  cd training && . .venv/bin/activate
  python -m tools.build_phrase_vocabulary --input path/to/docs --out outputs/phrase_vocab.json
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.phrase_intelligence import (
    build_phrase_vocabulary,
    extract_phrases_from_corpus_document,
    save_vocabulary,
)


def _load_documents(path: Path) -> list[dict]:
    docs: list[dict] = []
    if path.is_file():
        raw = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(raw, list):
            docs.extend(d for d in raw if isinstance(d, dict))
        elif isinstance(raw, dict):
            if "clips" in raw and "tracks" in raw:
                docs.append(raw)
            elif "document" in raw and isinstance(raw["document"], dict):
                docs.append(raw["document"])
        return docs

    for p in sorted(path.rglob("*.json")):
        try:
            raw = json.loads(p.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            continue
        if isinstance(raw, dict) and "clips" in raw and "tracks" in raw:
            docs.append(raw)
        elif isinstance(raw, dict) and isinstance(raw.get("document"), dict):
            docs.append(raw["document"])
    return docs


def main() -> None:
    parser = argparse.ArgumentParser(description="Build melodic phrase vocabulary")
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument(
        "--out",
        type=Path,
        default=ROOT / "outputs" / "phrase_vocab.json",
    )
    parser.add_argument("--min-count", type=int, default=2)
    args = parser.parse_args()

    docs = _load_documents(args.input)
    phrase_lists = [extract_phrases_from_corpus_document(d) for d in docs]
    vocab = build_phrase_vocabulary(phrase_lists, min_count=args.min_count)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    save_vocabulary(vocab, args.out)
    print(
        json.dumps(
            {
                "documents": len(docs),
                "vocabSize": len(vocab.entries),
                "top": [
                    {"key": e.signature.key, "count": e.count}
                    for e in vocab.top(10)
                ],
                "out": str(args.out),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
