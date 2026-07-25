"""Evaluation framework tests — synthetic data only, no Transformer."""

from __future__ import annotations

import json
from pathlib import Path

import torch
from omegaconf import OmegaConf
from torch.utils.data import DataLoader

from datasets import BuilderDataset, collate_sequences, load_builder_artifact
from evaluation import (
    BestMetricTracker,
    MetricRegistry,
    TopKAccuracyMetric,
    default_metric_registry,
    evaluate,
    format_console_report,
    prepare_metric_batch,
    report_to_json,
    write_report_json,
)
from evaluation.metrics.core import CrossEntropyMetric
from models import build_placeholder_model

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "sample_dataset"


def _tiny_model(vocab: int = 128, pad_id: int = 0):
    cfg = OmegaConf.create({"model": {"vocab_size": vocab, "pad_id": pad_id}})
    return build_placeholder_model(cfg, vocab_size=vocab, pad_id=pad_id)


def test_prepare_metric_batch_next_token() -> None:
    logits = torch.randn(2, 4, 10)
    input_ids = torch.tensor([[1, 2, 3, 0], [4, 5, 0, 0]])
    mask = torch.tensor([[1, 1, 1, 0], [1, 1, 0, 0]])
    batch = prepare_metric_batch(logits, input_ids, mask, pad_id=0)
    # valid targets: (2,3) from first seq and (5,) from second → 3 tokens
    assert batch.targets.tolist() == [2, 3, 5]
    assert batch.logits.shape == (3, 10)


def test_core_metrics_on_perfect_predictions() -> None:
    # Position 0 logits strongly predict class 2 (= target at position 1)
    logits = torch.tensor([[[0.0, 0.0, 10.0], [0.0, 0.0, 0.0]]])  # B=1,T=2,V=3
    input_ids = torch.tensor([[1, 2]])
    mask = torch.ones_like(input_ids)
    batch = prepare_metric_batch(logits, input_ids, mask, pad_id=0)

    ce = CrossEntropyMetric()
    top1 = TopKAccuracyMetric(1)
    ce.update(batch)
    top1.update(batch)
    assert batch.targets.tolist() == [2]
    assert top1.compute() == 1.0
    assert ce.compute() < 0.1


def test_metric_registry_custom_registration() -> None:
    registry = MetricRegistry()
    registry.register(TopKAccuracyMetric(3))
    assert registry.has("top_3_accuracy")
    assert "top_3_accuracy" in registry.names()


def test_evaluate_on_synthetic_builder_dataset() -> None:
    artifact = load_builder_artifact(FIXTURE)
    ds = BuilderDataset(FIXTURE, split="validation")
    model = _tiny_model(vocab=artifact.vocab_size_hint, pad_id=artifact.pad_id)

    report = evaluate(
        model,
        ds,
        split="validation",
        batch_size=1,
        pad_id=artifact.pad_id,
        metadata={"dataset_id": artifact.dataset_id},
    )

    assert report.split == "validation"
    assert report.sequences == 1
    assert report.batches == 1
    assert "cross_entropy" in report.metrics
    assert "perplexity" in report.metrics
    assert "top_1_accuracy" in report.metrics
    assert "top_5_accuracy" in report.metrics
    assert "chord_accuracy" in report.music_metrics
    assert report.music_metrics["chord_accuracy"] is None  # placeholder

    console = format_console_report(report)
    assert "cross_entropy" in console
    assert "chord_accuracy" in console

    payload = json.loads(report_to_json(report))
    assert payload["metrics"]["cross_entropy"] is not None
    assert payload["music_metrics"]["note_accuracy"] is None


def test_evaluate_dataloader_and_json_write(tmp_path: Path) -> None:
    artifact = load_builder_artifact(FIXTURE)
    ds = BuilderDataset(FIXTURE, split="train")
    loader = DataLoader(ds, batch_size=1, collate_fn=collate_sequences)
    model = _tiny_model(vocab=artifact.vocab_size_hint, pad_id=artifact.pad_id)
    report = evaluate(model, loader, split="train", pad_id=artifact.pad_id)
    path = write_report_json(report, tmp_path / "report.json")
    assert path.is_file()


def test_best_metric_tracker(tmp_path: Path) -> None:
    artifact = load_builder_artifact(FIXTURE)
    ds = BuilderDataset(FIXTURE, split="train")
    model = _tiny_model(vocab=artifact.vocab_size_hint, pad_id=artifact.pad_id)
    report = evaluate(model, ds, split="train", pad_id=artifact.pad_id, batch_size=1)

    tracker = BestMetricTracker(tmp_path / "ckpts", custom_metric="top_1_accuracy")
    improved = tracker.update(report, epoch=1, model_state=model.state_dict())
    assert improved["validation_loss"] is True
    assert improved["perplexity"] is True
    assert (tmp_path / "ckpts" / "best_validation_loss.pt").is_file()
    assert (tmp_path / "ckpts" / "best_perplexity.pt").is_file()
    assert (tmp_path / "ckpts" / "best_metrics.json").is_file()

    # Worse or equal — second update with same report should not improve loss again
    improved2 = tracker.update(report, epoch=2, model_state=model.state_dict())
    assert improved2["validation_loss"] is False


def test_default_registry_includes_music_placeholders() -> None:
    reg = default_metric_registry()
    for name in (
        "chord_accuracy",
        "rhythm_accuracy",
        "note_accuracy",
        "velocity_accuracy",
        "timing_accuracy",
        "structural_consistency",
    ):
        assert reg.has(name)
