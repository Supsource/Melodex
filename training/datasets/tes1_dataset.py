"""TES-1 dataset: song-level splits, first-party synthetic by default.

Blocked commercial datasets are refused unless MELODEX_DATASET_LEGAL_OVERRIDE=1.
Synthetic share is capped at 30% when mixed with allowed human data.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import torch
from torch.utils.data import Dataset

from datasets.license_policy import assert_corpus_allowed, legal_override_enabled
from generation.melody_decode import MelodyNote
from generation.tes1 import (
    EOS_STEP,
    EVENT_PAD,
    FIELD_VOCAB_SIZES,
    NUM_FIELDS,
    encode_tes1_document,
    forced_prefix_from_plan,
)
from generation.tansen_control import tansen_control_from_plan

SYNTHETIC_CAP = 0.30
PAD_ID = 0


def song_level_split(document_id: str) -> str:
    h = int(hashlib.sha1(document_id.encode("utf-8")).hexdigest()[:8], 16)
    r = h % 100
    if r < 80:
        return "train"
    if r < 90:
        return "validation"
    return "test"


def _note_from_corpus(raw: dict[str, Any]) -> MelodyNote:
    return MelodyNote(
        pitch=int(raw.get("pitch") or 60),
        velocity=int(raw.get("velocity") or 80),
        start_tick=int(raw.get("startTick") or raw.get("start_tick") or 0),
        duration_ticks=int(raw.get("durationTicks") or raw.get("duration_ticks") or 120),
    )


def tes1_steps_from_corpus_document(doc: dict[str, Any]) -> list[list[int]]:
    tracks = {t.get("id"): t for t in (doc.get("tracks") or []) if isinstance(t, dict)}
    melody: list[MelodyNote] = []
    bass: list[MelodyNote] = []
    chords: list[MelodyNote] = []
    for clip in doc.get("clips") or []:
        if not isinstance(clip, dict):
            continue
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        track = tracks.get(clip.get("trackId")) or {}
        role = str(track.get("role") or "").lower()
        tname = str(track.get("name") or "").lower()
        base = int(clip.get("startTick") or 0)
        notes = []
        for n in content.get("notes") or []:
            if not isinstance(n, dict):
                continue
            notes.append(
                MelodyNote(
                    pitch=int(n.get("pitch") or 60),
                    velocity=int(n.get("velocity") or 80),
                    start_tick=base + int(n.get("startTick") or 0),
                    duration_ticks=int(n.get("durationTicks") or 120),
                )
            )
        if "bass" in role or "bass" in tname:
            bass.extend(notes)
        elif "lead" in role or "melody" in role or "lead" in tname:
            melody.extend(notes)
        elif "harmon" in role or "chord" in tname or "keys" in tname or "piano" in tname:
            chords.extend(notes)
    timeline = doc.get("timeline") or {}
    ppq = int(timeline.get("ppq") or 480)
    length = int(timeline.get("lengthTicks") or 0)
    bars = max(4, min(32, (length // (ppq * 4)) or 8))
    regions = timeline.get("regions") or []
    structure = []
    for r in regions:
        if isinstance(r, dict):
            structure.append(
                {
                    "section": r.get("kind") or r.get("name") or "verse",
                    "bars": max(1, int(r.get("lengthTicks") or ppq * 16) // (ppq * 4)),
                }
            )
    return encode_tes1_document(
        melody=melody,
        bass=bass,
        chords=chords,
        structure=structure or None,
        bars=bars,
        include_prefix=True,
        include_eos=True,
    )


def make_synthetic_example(index: int, *, bars: int = 8) -> dict[str, Any]:
    """Deterministic first-party example — not a copy of a single template."""
    root = 36 + (index % 12)
    scale = [0, 2, 4, 5, 7, 9, 11]
    melody = [
        MelodyNote(
            pitch=60 + scale[(i + index) % 7],
            velocity=70 + (i * 3) % 40,
            start_tick=i * 240,
            duration_ticks=180,
        )
        for i in range(bars * 2)
    ]
    bass = [
        MelodyNote(
            pitch=root + (0 if i % 2 == 0 else 7),
            velocity=90,
            start_tick=i * 480,
            duration_ticks=420,
        )
        for i in range(bars * 2)
    ]
    chords = [
        MelodyNote(pitch=root + 24 + d, velocity=64, start_tick=b * 1920, duration_ticks=1800)
        for b in range(bars)
        for d in (0, 4, 7)
    ]
    plan = {
        "schemaVersion": "1.0.0",
        "genre": ("lofi", "house", "jazz", "rock")[index % 4],
        "mood": ("chill", "energetic", "dark", "happy")[index % 4],
        "tempoBpm": 80 + (index % 8) * 5,
        "key": "A minor",
        "bars": bars,
        "energy": 0.4 + (index % 5) * 0.1,
        "noteDensity": 0.5,
        "structure": [
            {"section": "verse", "bars": bars // 2},
            {"section": "chorus", "bars": bars - bars // 2},
        ],
        "harmony": {"progression": ["Am", "F", "C", "G"], "rhythmPattern": "hold"},
        "tracks": [{"type": "bass"}, {"type": "chords"}, {"type": "melody"}],
    }
    steps = encode_tes1_document(
        melody=melody,
        bass=bass,
        chords=chords,
        structure=plan["structure"],
        bars=bars,
        include_prefix=True,
        include_eos=True,
    )
    prefix = forced_prefix_from_plan(plan)
    return {
        "documentId": f"doc.synthetic.tansen.{index:05d}",
        "source": "first_party.synthetic",
        "split": song_level_split(f"doc.synthetic.tansen.{index:05d}"),
        "steps": steps,
        "prefixLen": len(prefix),
        "plan": plan,
    }


def build_tes1_shards(
    *,
    out_dir: str | Path,
    n_synthetic: int = 64,
    extra_documents: list[dict[str, Any]] | None = None,
    max_length: int = 512,
) -> dict[str, Any]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    examples: list[dict[str, Any]] = []
    for i in range(n_synthetic):
        examples.append(make_synthetic_example(i))

    human: list[dict[str, Any]] = []
    for doc in extra_documents or []:
        source = (doc.get("provenance") or {}).get("source")
        try:
            assert_corpus_allowed(source)
        except PermissionError:
            if legal_override_enabled():
                pass
            else:
                continue
        else:
            steps = tes1_steps_from_corpus_document(doc)
            did = str(doc.get("id") or "doc.unknown")
            human.append(
                {
                    "documentId": did,
                    "source": source or "unknown",
                    "split": song_level_split(did),
                    "steps": steps,
                    "prefixLen": 0,
                    "plan": {},
                }
            )

    if human:
        cap = int(len(human) * SYNTHETIC_CAP / max(1e-6, 1 - SYNTHETIC_CAP))
        examples = human + examples[:cap]
    for ex in examples:
        assert_corpus_allowed(ex["source"])

    by_split: dict[str, list[dict[str, Any]]] = {"train": [], "validation": [], "test": []}
    for ex in examples:
        by_split.setdefault(ex["split"], []).append(ex)

    for split, items in by_split.items():
        path = out / f"{split}.json"
        serializable = []
        for ex in items:
            steps = ex["steps"][:max_length]
            serializable.append(
                {
                    "documentId": ex["documentId"],
                    "source": ex["source"],
                    "split": split,
                    "prefixLen": int(ex.get("prefixLen") or 0),
                    "plan": ex.get("plan") or {},
                    "steps": steps,
                }
            )
        path.write_text(json.dumps({"examples": serializable}, indent=2) + "\n", encoding="utf-8")

    manifest = {
        "schemaVersion": "1.0.0",
        "datasetId": "tansen.tes1.v1",
        "tesVersion": "1.0.0",
        "fieldVocabSizes": FIELD_VOCAB_SIZES,
        "maxLength": max_length,
        "syntheticCap": SYNTHETIC_CAP,
        "counts": {k: len(v) for k, v in by_split.items()},
        "documentCount": len(examples),
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


class Tes1Dataset(Dataset[dict[str, Any]]):
    def __init__(self, root: str | Path, *, split: str = "train", max_length: int = 512) -> None:
        path = Path(root) / f"{split}.json"
        raw = json.loads(path.read_text(encoding="utf-8"))
        self.examples = raw["examples"]
        self.max_length = max_length
        self.pad_id = PAD_ID

    def __len__(self) -> int:
        return len(self.examples)

    def __getitem__(self, index: int) -> dict[str, Any]:
        ex = self.examples[index]
        steps = list(ex["steps"])
        if not steps:
            steps = [list(EOS_STEP)]
        if len(steps) > self.max_length:
            steps = steps[: self.max_length]
        seq_len = len(steps)
        pad_len = self.max_length - seq_len
        if pad_len > 0:
            steps = steps + [[EVENT_PAD, 0, 0, 0, 0, 0, 0, 0]] * pad_len
        ids = torch.tensor(steps, dtype=torch.long)
        mask = torch.zeros(self.max_length, dtype=torch.long)
        mask[:seq_len] = 1
        labels = ids.clone()
        labels[mask == 0] = -100
        # Mask forced prefix labels so capacity goes to NOTE/REST
        prefix_len = min(int(ex.get("prefixLen") or 0), seq_len)
        if prefix_len > 0:
            labels[:prefix_len] = -100
        ctrl = tansen_control_from_plan(ex.get("plan") or {})
        return {
            "input_ids": ids,
            "attention_mask": mask,
            "labels": labels,
            "control": torch.tensor(ctrl["control"], dtype=torch.float32),
            "genre_id": torch.tensor(ctrl["genre_id"], dtype=torch.long),
            "mood_id": torch.tensor(ctrl["mood_id"], dtype=torch.long),
            "key_id": torch.tensor(ctrl["key_id"], dtype=torch.long),
            "documentId": ex["documentId"],
        }


def collate_tes1(batch: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "input_ids": torch.stack([b["input_ids"] for b in batch]),
        "attention_mask": torch.stack([b["attention_mask"] for b in batch]),
        "labels": torch.stack([b["labels"] for b in batch]),
        "control": torch.stack([b["control"] for b in batch]),
        "genre_id": torch.stack([b["genre_id"] for b in batch]),
        "mood_id": torch.stack([b["mood_id"] for b in batch]),
        "key_id": torch.stack([b["key_id"] for b in batch]),
    }


__all__ = [
    "Tes1Dataset",
    "SYNTHETIC_CAP",
    "build_tes1_shards",
    "collate_tes1",
    "make_synthetic_example",
    "song_level_split",
    "tes1_steps_from_corpus_document",
]
