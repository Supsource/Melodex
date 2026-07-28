"""PFM v2 — Compound Word pipeline smoke test.

Covers: tokenizer → dataset → model forward → trainer → generation.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest
import torch
from omegaconf import OmegaConf

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from generation.compound_word import (
    EVENT_EOS,
    EVENT_NOTE,
    EVENT_PAD,
    FIELD_VOCAB_SIZES,
    NUM_FIELDS,
    PAD_STEP,
    decode_compound_steps,
    encode_compound_steps,
)
from generation.melody_decode import MelodyNote
from models.project_foundation_v2 import (
    ProjectFoundationModelV2,
    build_project_foundation_model_v2,
)
from tools.densify_compound_word import densify_compound_word
from training import CheckpointManager, TrainLogger, seed_everything
from evaluation.tracking import BestMetricTracker


def _make_test_notes(n: int = 8) -> list[MelodyNote]:
    """Generate n test notes spanning 2 bars."""
    return [
        MelodyNote(
            pitch=60 + (i % 12),
            velocity=80,
            start_tick=i * 240,
            duration_ticks=240,
        )
        for i in range(n)
    ]


def _make_test_corpus_doc(doc_id: str, n_notes: int = 16) -> dict:
    """Build a minimal CorpusDocument-like dict with lead notes."""
    notes = _make_test_notes(n_notes)
    return {
        "id": doc_id,
        "metadata": {"tags": ["train"]},
        "provenance": {},
        "tracks": [
            {"id": "t1", "role": "role.lead", "name": "melody"},
        ],
        "clips": [
            {
                "trackId": "t1",
                "startTick": 0,
                "content": {
                    "kind": "midi",
                    "notes": [
                        {
                            "pitch": n.pitch,
                            "velocity": n.velocity,
                            "startTick": n.start_tick,
                            "durationTicks": n.duration_ticks,
                        }
                        for n in notes
                    ],
                },
            }
        ],
    }


def test_densify_compound_word():
    """Densify produces compound word sequences with correct shape."""
    docs = [_make_test_corpus_doc(f"doc.test.{i}", 16) for i in range(4)]
    artifact = densify_compound_word(
        docs, max_length=32, dataset_id="test.cp"
    )
    assert artifact["manifest"]["representation"] == "compound_word"
    assert artifact["vocabularyManifest"]["representation"] == "compound_word"
    assert artifact["vocabularyManifest"]["fieldsPerStep"] == NUM_FIELDS

    # Check sequences
    for shard in artifact["shards"]:
        for seq in shard["sequences"]:
            flat = seq["typeIds"]
            # Flat length should be max_length * NUM_FIELDS
            assert len(flat) == 32 * NUM_FIELDS


def test_densify_to_dataset_roundtrip(tmp_path: Path):
    """Write densified artifact, load it back via CompoundWordLMDataset."""
    docs = [
        _make_test_corpus_doc("doc.a", 12),
        _make_test_corpus_doc("doc.b", 12),
    ]
    # Add one validation doc
    docs[1]["metadata"] = {"tags": ["validation"]}

    artifact = densify_compound_word(
        docs, max_length=32, dataset_id="test.cp.roundtrip"
    )

    dataset_path = tmp_path / "dataset.json"
    dataset_path.write_text(json.dumps(artifact, indent=2), encoding="utf-8")

    from datasets.compound_word_dataset import CompoundWordLMDataset

    train_ds = CompoundWordLMDataset(
        dataset_path, split="train", max_length=32
    )
    assert len(train_ds) >= 1
    item = train_ds[0]
    assert item["input_ids"].shape == (32, 5)
    assert item["attention_mask"].shape == (32,)
    assert item["labels"].shape == (32, 5)
    assert item["control"].shape[0] == 32  # CONTROL_DIM


def test_model_v2_forward():
    """V2 model accepts [B, T, 5] and returns 5 logit tensors."""
    model = ProjectFoundationModelV2(
        d_model=64, n_heads=4, n_layers=2, max_seq_len=64
    )
    ids = torch.randint(0, 3, (2, 8, NUM_FIELDS))
    # Clamp each field to its vocab
    for f in range(NUM_FIELDS):
        ids[:, :, f] = ids[:, :, f] % FIELD_VOCAB_SIZES[f]
    mask = torch.ones(2, 8, dtype=torch.long)
    ctrl = torch.randn(2, 32)
    out = model(ids, mask, control=ctrl)
    logits = out["logits"]
    assert len(logits) == NUM_FIELDS
    for f, lgt in enumerate(logits):
        assert lgt.shape == (2, 8, FIELD_VOCAB_SIZES[f])


def test_model_v2_generate():
    """V2 model generates compound word sequences."""
    model = ProjectFoundationModelV2(
        d_model=64, n_heads=4, n_layers=2, max_seq_len=64
    )
    prompt = torch.zeros(1, 1, NUM_FIELDS, dtype=torch.long)
    ctrl = torch.randn(1, 32)
    out = model.generate(prompt, control=ctrl, max_new_tokens=4, temperature=1.0)
    assert out.shape[0] == 1
    assert out.shape[1] >= 2  # at least prompt + 1 generated
    assert out.shape[2] == NUM_FIELDS


def test_smoke_train_v2(tmp_path: Path):
    """Full v2 training smoke test: densify → dataset → train → generate."""
    seed_everything(0)

    # Create corpus
    docs = [_make_test_corpus_doc(f"doc.smoke.{i}", 16) for i in range(3)]
    docs[0]["metadata"] = {"tags": ["train"]}
    docs[1]["metadata"] = {"tags": ["train"]}
    docs[2]["metadata"] = {"tags": ["validation"]}

    artifact = densify_compound_word(
        docs, max_length=32, dataset_id="test.cp.smoke"
    )
    dataset_path = tmp_path / "dataset.json"
    dataset_path.write_text(json.dumps(artifact, indent=2), encoding="utf-8")

    from datasets.compound_word_dataset import (
        CompoundWordLMDataset,
        collate_compound_word,
    )
    from torch.utils.data import DataLoader
    from training.compound_word_trainer import (
        CompoundWordTrainer,
        CompoundWordTrainerConfig,
    )

    train_ds = CompoundWordLMDataset(
        dataset_path, split="train", max_length=32
    )
    val_ds = CompoundWordLMDataset(
        dataset_path, split="validation", max_length=32
    )
    train_loader = DataLoader(
        train_ds, batch_size=2, shuffle=False, collate_fn=collate_compound_word
    )
    val_loader = DataLoader(
        val_ds, batch_size=2, shuffle=False, collate_fn=collate_compound_word
    )

    cfg = OmegaConf.create({
        "model": {
            "d_model": 64,
            "n_heads": 4,
            "n_layers": 2,
            "dim_feedforward": 128,
            "dropout": 0.0,
            "max_seq_len": 64,
            "control_dim": 32,
        }
    })
    model = build_project_foundation_model_v2(cfg, pad_id=0)

    logger = TrainLogger(run_dir=tmp_path / "run", tensorboard=False, wandb_enabled=False)
    ckpt = CheckpointManager(
        directory=tmp_path / "ckpts", filename_pattern="pfm-v2-{epoch:02d}", save_last=True
    )
    best = BestMetricTracker(tmp_path / "ckpts", custom_metric="top_1_accuracy")

    trainer = CompoundWordTrainer(
        model=model,
        train_loader=train_loader,
        val_loader=val_loader,
        logger=logger,
        checkpoint=ckpt,
        best_tracker=best,
        config=CompoundWordTrainerConfig(
            max_epochs=2,
            lr=1e-3,
            warmup_steps=1,
            early_stopping_patience=0,
            device="cpu",
            log_every_n_steps=1,
        ),
    )
    result = trainer.fit()
    assert result["stopped_epoch"] >= 1

    # Generate from trained model
    steps = model.sample_melody_events_v2(
        control=torch.randn(32), n_notes=4, temperature=1.0
    )
    assert len(steps) == 4
    assert len(steps[0]) == NUM_FIELDS

    # Decode back to notes
    notes = decode_compound_steps(steps)
    # Some notes may decode (others may be PAD/EOS event types)
    assert isinstance(notes, list)

    logger.close()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
