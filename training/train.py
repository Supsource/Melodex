#!/usr/bin/env python3
"""Melodex AI training entrypoint (scaffold — no Transformer training yet)."""

from __future__ import annotations

import logging
from pathlib import Path

import hydra
from hydra.core.hydra_config import HydraConfig
from omegaconf import DictConfig, OmegaConf

from datasets import create_dataloader, load_builder_artifact
from models import build_placeholder_model
from models.placeholder import count_parameters
from training import CheckpointManager, create_logger, seed_everything

log = logging.getLogger(__name__)


@hydra.main(version_base=None, config_path="configs", config_name="config")
def main(cfg: DictConfig) -> None:
    logging.basicConfig(level=logging.INFO)
    seed_everything(int(cfg.seed))

    run_dir = Path(HydraConfig.get().runtime.output_dir)
    logger = create_logger(cfg, run_dir)
    logger.log_config(cfg)

    artifact = load_builder_artifact(cfg.data.root)
    log.info(
        "Loaded dataset id=%s sequences(train)=%s vocab_hint=%s",
        artifact.dataset_id,
        len(artifact.sequences_for_split("train")),
        artifact.vocab_size_hint,
    )

    model = build_placeholder_model(
        cfg,
        vocab_size=artifact.vocab_size_hint,
        pad_id=artifact.pad_id,
    )
    params = count_parameters(model)
    log.info("Placeholder model parameters: %s", params)
    logger.log_text("model/notes", "Scaffold only — Transformer not implemented.")

    train_loader = create_dataloader(cfg.data, split=str(cfg.data.split))
    batch = next(iter(train_loader))
    log.info(
        "Smoke batch shapes input_ids=%s attention_mask=%s",
        tuple(batch["input_ids"].shape),
        tuple(batch["attention_mask"].shape),
    )

    ckpt = CheckpointManager(
        directory=run_dir / str(cfg.trainer.checkpoint.dir),
        filename_pattern=str(cfg.trainer.checkpoint.filename),
        save_last=bool(cfg.trainer.checkpoint.save_last),
    )
    ckpt_path = ckpt.save(
        epoch=0,
        model_state=model.state_dict(),
        metadata={
            "dataset_id": artifact.dataset_id,
            "notes": "scaffold-checkpoint-no-training",
            "config": OmegaConf.to_container(cfg, resolve=True),
        },
    )
    log.info("Wrote scaffold checkpoint: %s", ckpt_path)
    logger.log_metrics({"scaffold/batches_seen": 1, "scaffold/param_total": params["total"]}, step=0)

    log.warning(
        "Training loop is intentionally not implemented. "
        "This entrypoint only validates config, data loading, logging, and checkpoints."
    )
    logger.close()


if __name__ == "__main__":
    main()
