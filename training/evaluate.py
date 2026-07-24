#!/usr/bin/env python3
"""Melodex AI evaluation entrypoint (scaffold)."""

from __future__ import annotations

import logging
from pathlib import Path

import hydra
from hydra.core.hydra_config import HydraConfig
from omegaconf import DictConfig

from datasets import create_dataloader, load_builder_artifact
from evaluation import evaluate_dataloader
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
        log.warning("No validation split — falling back to train for scaffold evaluate.")
        split = "train"
        loader = create_dataloader(cfg.data, split=split)

    summary = evaluate_dataloader(
        model,
        loader,
        device=str(cfg.device),
        max_batches=int(cfg.trainer.get("limit_val_batches") or 0) or None,
    )
    log.info("Evaluation summary: %s", summary)
    logger.log_metrics(
        {
            "eval/batches": summary.batches,
            "eval/sequences": summary.sequences,
            "eval/mean_valid_tokens": summary.mean_valid_tokens,
        },
        step=0,
    )
    logger.close()


if __name__ == "__main__":
    main()
