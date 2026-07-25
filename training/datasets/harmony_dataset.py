"""
Harmony progression dataset for Melodex Harmony Transformer v0.

Each training example is a chord-id sequence used for next-chord prediction
(causal LM over a small chord vocabulary).

Sources (in order of preference):
1. ``harmony.json`` / ``harmony_sequences.json`` beside the Dataset Builder export
2. CHORD_ID payloads extracted from Dataset Builder shards
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterator

import torch
from torch.utils.data import Dataset

from .builder_dataset import load_builder_artifact
from .types import TrainingDatasetArtifact

# Melodex tokenizer typeId for TokenType.ChordId
CHORD_ID_TYPE = 93

PAD_TOKEN = "<pad>"
BOS_TOKEN = "<bos>"
EOS_TOKEN = "<eos>"
UNK_TOKEN = "<unk>"


@dataclass(frozen=True)
class HarmonyVocab:
    """String chord ids ↔ integer indices."""

    stoi: dict[str, int]
    itos: list[str]

    @property
    def pad_id(self) -> int:
        return self.stoi[PAD_TOKEN]

    @property
    def bos_id(self) -> int:
        return self.stoi[BOS_TOKEN]

    @property
    def eos_id(self) -> int:
        return self.stoi[EOS_TOKEN]

    @property
    def unk_id(self) -> int:
        return self.stoi[UNK_TOKEN]

    def __len__(self) -> int:
        return len(self.itos)

    def encode(self, chord: str) -> int:
        return self.stoi.get(chord, self.unk_id)

    def decode(self, index: int) -> str:
        if 0 <= index < len(self.itos):
            return self.itos[index]
        return UNK_TOKEN

    def to_json(self) -> dict[str, Any]:
        return {"itos": self.itos}

    @classmethod
    def from_chords(cls, chords: list[str]) -> HarmonyVocab:
        specials = [PAD_TOKEN, BOS_TOKEN, EOS_TOKEN, UNK_TOKEN]
        unique = sorted({c for c in chords if c})
        itos = specials + unique
        stoi = {t: i for i, t in enumerate(itos)}
        return cls(stoi=stoi, itos=itos)

    @classmethod
    def from_json(cls, raw: dict[str, Any]) -> HarmonyVocab:
        itos = list(raw["itos"])
        stoi = {t: i for i, t in enumerate(itos)}
        return cls(stoi=stoi, itos=itos)


@dataclass(frozen=True)
class HarmonyDocument:
    document_id: str
    split: str
    chords: tuple[str, ...]


def _collapse_consecutive(chords: list[str]) -> list[str]:
    out: list[str] = []
    for c in chords:
        if not out or out[-1] != c:
            out.append(c)
    return out


def extract_chords_from_tokens(
    type_ids: list[int],
    payloads: list[Any],
) -> list[str]:
    chords: list[str] = []
    for tid, payload in zip(type_ids, payloads):
        if tid != CHORD_ID_TYPE:
            continue
        if isinstance(payload, str) and payload:
            chords.append(payload)
    return chords


def extract_harmony_documents_from_artifact(
    artifact: TrainingDatasetArtifact,
) -> list[HarmonyDocument]:
    """Rebuild per-document chord sequences from builder shards."""
    by_doc: dict[str, list[tuple[int, list[str]]]] = {}
    split_by_doc: dict[str, str] = {}

    for shard in artifact.shards:
        for seq in shard.sequences:
            chords = extract_chords_from_tokens(list(seq.type_ids), list(seq.payloads))
            by_doc.setdefault(seq.document_id, []).append((seq.window_index, chords))
            split_by_doc.setdefault(seq.document_id, shard.split)

    docs: list[HarmonyDocument] = []
    for doc_id, windows in sorted(by_doc.items()):
        windows.sort(key=lambda x: x[0])
        merged: list[str] = []
        for _, chords in windows:
            merged.extend(chords)
        collapsed = _collapse_consecutive(merged)
        if len(collapsed) < 2:
            continue
        docs.append(
            HarmonyDocument(
                document_id=doc_id,
                split=split_by_doc.get(doc_id, "train"),
                chords=tuple(collapsed),
            )
        )
    return docs


def load_harmony_json(path: Path) -> list[HarmonyDocument]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    documents = raw["documents"] if isinstance(raw, dict) else raw
    out: list[HarmonyDocument] = []
    for item in documents:
        chords = [str(c) for c in item["chords"]]
        if len(chords) < 2:
            continue
        out.append(
            HarmonyDocument(
                document_id=str(item.get("id") or item.get("documentId")),
                split=str(item.get("split", "train")),
                chords=tuple(chords),
            )
        )
    return out


def resolve_harmony_documents(root: str | Path) -> list[HarmonyDocument]:
    root_path = Path(root).expanduser().resolve()
    candidates = [
        root_path / "harmony.json",
        root_path / "harmony_sequences.json",
        root_path.parent / "harmony.json" if root_path.is_file() else None,
    ]
    for candidate in candidates:
        if candidate is not None and candidate.is_file():
            return load_harmony_json(candidate)

    artifact = load_builder_artifact(root_path)
    return extract_harmony_documents_from_artifact(artifact)


class HarmonyDataset(Dataset[dict[str, Any]]):
    """
    Causal next-chord dataset.

    Item:
      input_ids: LongTensor [T]   (BOS + chords[:-1] + optional pad)
      labels: LongTensor [T]     (chords + EOS, ignore_index on pad)
      attention_mask: LongTensor [T]
      document_id: str
    """

    def __init__(
        self,
        root: str | Path | None = None,
        *,
        split: str = "train",
        max_length: int = 64,
        documents: list[HarmonyDocument] | None = None,
        vocab: HarmonyVocab | None = None,
    ) -> None:
        if documents is None:
            if root is None:
                raise ValueError("root or documents is required")
            documents = resolve_harmony_documents(root)

        self.split = split
        self.max_length = max_length
        self.documents = [d for d in documents if d.split == split]
        if not self.documents:
            raise ValueError(f"No harmony documents for split={split!r}")

        all_chords = [c for d in documents for c in d.chords]
        self.vocab = vocab or HarmonyVocab.from_chords(all_chords)
        self.examples = self._build_examples()

    def _build_examples(self) -> list[dict[str, Any]]:
        examples: list[dict[str, Any]] = []
        pad = self.vocab.pad_id
        bos = self.vocab.bos_id
        eos = self.vocab.eos_id
        ignore = -100

        for doc in self.documents:
            ids = [self.vocab.encode(c) for c in doc.chords]
            # Causal: input = BOS + c0..c_{n-2}, labels = c0..c_{n-1} + EOS  (same length)
            # Simpler teacher forcing: tokens = BOS + chords + EOS
            # input = tokens[:-1], labels = tokens[1:]
            tokens = [bos] + ids + [eos]
            if len(tokens) < 2:
                continue
            # Truncate from the left to keep recent harmonic context
            if len(tokens) > self.max_length + 1:
                tokens = tokens[-(self.max_length + 1) :]

            input_ids = tokens[:-1]
            labels = tokens[1:]
            length = len(input_ids)
            if length > self.max_length:
                input_ids = input_ids[-self.max_length :]
                labels = labels[-self.max_length :]
                length = self.max_length

            pad_len = self.max_length - length
            attn = [1] * length + [0] * pad_len
            input_ids = input_ids + [pad] * pad_len
            labels = labels + [ignore] * pad_len

            examples.append(
                {
                    "input_ids": torch.tensor(input_ids, dtype=torch.long),
                    "labels": torch.tensor(labels, dtype=torch.long),
                    "attention_mask": torch.tensor(attn, dtype=torch.long),
                    "document_id": doc.document_id,
                }
            )
        if not examples:
            raise ValueError(f"No harmony examples built for split={self.split!r}")
        return examples

    def __len__(self) -> int:
        return len(self.examples)

    def __getitem__(self, index: int) -> dict[str, Any]:
        return self.examples[index]


def collate_harmony(batch: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "input_ids": torch.stack([b["input_ids"] for b in batch], dim=0),
        "labels": torch.stack([b["labels"] for b in batch], dim=0),
        "attention_mask": torch.stack([b["attention_mask"] for b in batch], dim=0),
        "document_id": [b["document_id"] for b in batch],
    }


def iter_split_loaders(
    root: str | Path,
    *,
    batch_size: int,
    max_length: int = 64,
    num_workers: int = 0,
) -> tuple[HarmonyVocab, dict[str, Any]]:
    """Build train/val/test datasets sharing one vocab (fit on all docs)."""
    from torch.utils.data import DataLoader

    docs = resolve_harmony_documents(root)
    vocab = HarmonyVocab.from_chords([c for d in docs for c in d.chords])
    loaders: dict[str, Any] = {}
    for split in ("train", "validation", "test"):
        split_docs = [d for d in docs if d.split == split]
        if not split_docs:
            continue
        ds = HarmonyDataset(
            documents=docs,
            vocab=vocab,
            split=split,
            max_length=max_length,
        )
        loaders[split] = DataLoader(
            ds,
            batch_size=batch_size,
            shuffle=(split == "train"),
            num_workers=num_workers,
            collate_fn=collate_harmony,
        )
    if "train" not in loaders:
        raise ValueError("Harmony dataset has no train split")
    return vocab, loaders
