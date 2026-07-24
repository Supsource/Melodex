#!/usr/bin/env python3
"""Evaluate Melodex Harmony Transformer v0."""

from __future__ import annotations

import json
import logging
from pathlib import Path

import hydra
import torch
from hydra.core.hydra_config import HydraConfig
from omegaconf import DictConfig

from datasets.harmony_dataset import iter_split_loaders
from evaluation import (
    BestMetricTracker,
    format_console_report,
    log_report_tensorboard,
    write_report_json,
)
from evaluation.metrics import MetricBatch, default_metric_registry
from evaluation.report import EvaluationReport, MetricValue
from models.harmony_transformer import build_harmony_transformer
from training import create_logger, seed_everything

log = logging.getLogger(__name__)


@torch.no_grad()
def evaluate_harmony(
    model: torch.nn.Module,
    loader,
    *,
    device: str,
    split: str,
) -> EvaluationReport:
    model.eval()
    model.to(device)
    registry = default_metric_registry(include_music_placeholders=True)
    registry.reset_all()
    batches = sequences = tokens = 0
    for batch in loader:
        input_ids = batch["input_ids"].to(device)
        labels = batch["labels"].to(device)
        attention_mask = batch["attention_mask"].to(device)
        logits = model(input_ids, attention_mask)["logits"]
        flat_logits = logits.reshape(-1, logits.size(-1))
        flat_labels = labels.reshape(-1)
        mask = flat_labels.ne(-100)
        registry.update_all(
            MetricBatch(
                logits=flat_logits[mask],
                targets=flat_labels[mask],
                input_ids=input_ids,
                attention_mask=attention_mask,
                full_logits=logits,
            )
        )
        batches += 1
        sequences += int(input_ids.size(0))
        tokens += int(mask.sum().item())

    computed = registry.compute_all()
    details = [
        MetricValue(
            name=name,
            value=computed[name],
            higher_is_better=m.higher_is_better,
            category=getattr(m, "category", "core"),
            notes=getattr(m, "notes", None),
        )
        for name, m in registry.items()
    ]
    music = {
        d.name: (None if d.value != d.value else d.value)
        for d in details
        if d.category == "music"
    }
    core = {d.name: d.value for d in details if d.category != "music"}
    return EvaluationReport(
        split=split,
        batches=batches,
        sequences=sequences,
        tokens=tokens,
        metrics=core,
        metric_details=details,
        music_metrics=music,
    )


@hydra.main(version_base=None, config_path="configs", config_name="config")
def main(cfg: DictConfig) -> None:
    logging.basicConfig(level=logging.INFO)
    seed_everything(int(cfg.seed))
    run_dir = Path(HydraConfig.get().runtime.output_dir)
    logger = create_logger(cfg, run_dir)
    logger.log_config(cfg)

    vocab, loaders = iter_split_loaders(
        cfg.data.root,
        batch_size=int(cfg.data.batch_size),
        max_length=int(cfg.data.get("max_length", 64)),
    )
    model = build_harmony_transformer(cfg, vocab_size=len(vocab), pad_id=vocab.pad_id)

    ckpt = cfg.get("checkpoint_path")
    if ckpt:
        payload = torch.load(str(ckpt), map_location="cpu", weights_only=False)
        model.load_state_dict(payload["model_state"])
        log.info("Loaded checkpoint %s", ckpt)

    split = "validation" if "validation" in loaders else "train"
    report = evaluate_harmony(model, loaders[split], device=str(cfg.device), split=split)
    log.info("\n%s", format_console_report(report))
    write_report_json(report, run_dir / "evaluation_report.json")
    log_report_tensorboard(
        report,
        log_dir=run_dir / str(cfg.trainer.logging.get("tensorboard_dir", "runs")) / "eval",
    )
    tracker = BestMetricTracker(run_dir / "checkpoints", custom_metric="top_1_accuracy")
    tracker.update(report, epoch=0, model_state=model.state_dict())
    logger.close()


if __name__ == "__main__":
    main()
