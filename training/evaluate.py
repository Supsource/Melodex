#!/usr/bin/env python3
"""Melodex AI evaluation entrypoint."""

from __future__ import annotations

import logging
from pathlib import Path

import hydra
from hydra.core.hydra_config import HydraConfig
from omegaconf import DictConfig

from datasets import create_dataloader, load_builder_artifact
from evaluation import (
    BestMetricTracker,
    evaluate,
    format_console_report,
    log_report_tensorboard,
    write_report_json,
)
from models import build_placeholder_model
from training import create_logger, seed_everything

log = logging.getLogger(__name__)


@hydra.main(version_base=None, config_path="configs", config_name="config")
def main(cfg: DictConfig) -> None:
    logging.basicConfig(level=logging.INFO)
    seed_everything(int(cfg.seed))

    run_dir = Path(HydraConfig.get().runtime.output_dir)
    logger = create_logger(cfg, run_dir)
    logger.log_config(cfg)

    artifact = load_builder_artifact(cfg.data.root)
    model = build_placeholder_model(
        cfg,
        vocab_size=artifact.vocab_size_hint,
        pad_id=artifact.pad_id,
    )

    split = "validation"
    try:
        loader = create_dataloader(cfg.data, split=split)
    except ValueError:
        log.warning("No validation split — falling back to train.")
        split = "train"
        loader = create_dataloader(cfg.data, split=split)

    report = evaluate(
        model,
        loader,
        split=split,
        device=str(cfg.device),
        pad_id=artifact.pad_id,
        max_batches=int(cfg.trainer.get("limit_val_batches") or 0) or None,
        metadata={"dataset_id": artifact.dataset_id},
    )

    console = format_console_report(report)
    log.info("\n%s", console)

    json_path = write_report_json(report, run_dir / "evaluation_report.json")
    log.info("Wrote JSON report: %s", json_path)

    tb_dir = run_dir / str(cfg.trainer.logging.get("tensorboard_dir", "runs")) / "eval"
    log_report_tensorboard(report, log_dir=tb_dir, step=0)
    logger.log_metrics(
        {f"eval/{k}": v for k, v in report.metrics.items() if v == v},
        step=0,
    )

    tracker = BestMetricTracker(
        run_dir / "checkpoints",
        custom_metric=cfg.trainer.get("best_custom_metric"),
    )
    improved = tracker.update(
        report,
        epoch=0,
        model_state=model.state_dict(),
    )
    log.info("Best-metric updates: %s", improved)
    log.info("Best summary: %s", tracker.summary())

    logger.close()


if __name__ == "__main__":
    main()
