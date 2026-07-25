"""Project Foundation Model v0 tests — assemble, dataset, smoke train, generate."""

from __future__ import annotations

import json
from pathlib import Path

import torch
from omegaconf import OmegaConf

from datasets.project_lm_dataset import iter_project_lm_loaders
from export.project_foundation_onnx import export_project_foundation_onnx
from generation import (
    StructuredGenerationRequest,
    assemble_corpus_document,
    generate_project,
    request_to_control_vector,
)
from models.project_foundation import (
    ProjectFoundationModel,
    build_project_foundation_model,
    count_parameters,
)
from training import CheckpointManager, TrainLogger, seed_everything
from training.project_foundation_trainer import (
    ProjectFoundationTrainer,
    ProjectFoundationTrainerConfig,
)
from evaluation.tracking import BestMetricTracker

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "sample_dataset"


def test_structured_request_from_prompt() -> None:
    req = StructuredGenerationRequest.from_prompt("Generate a melodic house groove.")
    assert req.genre == "house"
    assert "melodic" in req.mood or req.mood == "melodic"
    assert 4 <= req.bars <= 8
    vec = request_to_control_vector(req)
    assert len(vec) == 32
    assert 0.0 <= vec[0] <= 1.0


def test_assemble_multi_track_corpus() -> None:
    req = StructuredGenerationRequest.from_prompt("Generate a melodic house groove.")
    doc = assemble_corpus_document(req, model_pitches=[60, 64, 67, 72])
    assert doc["schema"]["corpusSchemaVersion"] == "1.0.0"
    roles = {t["role"] for t in doc["tracks"]}
    assert "role.drums" in roles
    assert "role.bass" in roles
    assert "role.harmony" in roles
    assert "role.lead" in roles
    assert "role.pad" in roles
    assert len(doc["clips"]) == len(doc["tracks"])
    midi_clips = [
        c for c in doc["clips"] if c["content"].get("kind") == "midi"
    ]
    assert len(midi_clips) >= 4
    total_notes = sum(len(c["content"]["notes"]) for c in midi_clips)
    assert total_notes > 0
    assert "no_audio" in doc["metadata"]["tags"]
    assert "no_lyrics" in doc["metadata"]["tags"]
    assert doc["timeline"]["defaultBpm"] == req.resolved_tempo()


def test_generate_project_without_model() -> None:
    doc = generate_project("Generate a melodic house groove.")
    assert len(doc["tracks"]) >= 5
    assert doc["extensions"]["projectFoundation"]["assembledTypeIds"]


def test_project_lm_dataset_fixture() -> None:
    vocab_size, pad_id, loaders = iter_project_lm_loaders(
        FIXTURE, batch_size=2, max_length=16
    )
    assert vocab_size >= 15000
    assert pad_id == 0
    assert "train" in loaders
    batch = next(iter(loaders["train"]))
    assert batch["input_ids"].shape[1] == 16
    assert batch["control"].shape[1] == 32
    assert batch["labels"].shape == batch["input_ids"].shape


def test_project_foundation_forward() -> None:
    model = ProjectFoundationModel(
        vocab_size=512, d_model=64, n_heads=4, n_layers=2, max_seq_len=64
    )
    ids = torch.randint(0, 512, (2, 8))
    mask = torch.ones(2, 8, dtype=torch.long)
    ctrl = torch.randn(2, 32)
    out = model(ids, mask, control=ctrl)
    assert out["logits"].shape == (2, 8, 512)


def test_project_foundation_smoke_train_and_generate(tmp_path: Path) -> None:
    seed_everything(0)
    vocab_size, pad_id, loaders = iter_project_lm_loaders(
        FIXTURE, batch_size=1, max_length=16
    )
    cfg = OmegaConf.create(
        {
            "model": {
                "d_model": 64,
                "n_heads": 4,
                "n_layers": 2,
                "dim_feedforward": 128,
                "dropout": 0.0,
                "max_seq_len": 64,
                "control_dim": 32,
            }
        }
    )
    # Small vocab for smoke — clamp fixture ids fit in 512
    model = build_project_foundation_model(cfg, vocab_size=max(vocab_size, 512), pad_id=pad_id)
    assert count_parameters(model)["trainable"] > 0

    logger = TrainLogger(run_dir=tmp_path / "run", tensorboard=False, wandb_enabled=False)
    ckpt = CheckpointManager(
        directory=tmp_path / "ckpts", filename_pattern="pfm-{epoch:02d}", save_last=True
    )
    best = BestMetricTracker(tmp_path / "ckpts", custom_metric="top_1_accuracy")

    trainer = ProjectFoundationTrainer(
        model=model,
        train_loader=loaders["train"],
        val_loader=loaders.get("validation"),
        logger=logger,
        checkpoint=ckpt,
        best_tracker=best,
        config=ProjectFoundationTrainerConfig(
            max_epochs=1,
            lr=1e-3,
            warmup_steps=1,
            early_stopping_patience=0,
            device="cpu",
            log_every_n_steps=1,
        ),
    )
    result = trainer.fit()
    assert result["stopped_epoch"] == 1

    doc = generate_project(
        StructuredGenerationRequest.from_prompt("melodic house groove"),
        model=model,
        temperature=1.0,
        max_new_tokens=8,
        n_pitch_samples=8,
        device="cpu",
    )
    assert len(doc["tracks"]) >= 5
    out = tmp_path / "idea.json"
    out.write_text(json.dumps(doc), encoding="utf-8")
    assert out.is_file()

    onnx_path = export_project_foundation_onnx(
        model, tmp_path / "pfm.onnx", sequence_length=8
    )
    assert onnx_path.is_file()
    logger.close()
