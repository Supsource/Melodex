#!/usr/bin/env python3
"""Train Melodex Harmony Transformer v0 (next-chord prediction)."""

from __future__ import annotations

import json
import logging
from pathlib import Path

import hydra
from hydra.core.hydra_config import HydraConfig
from omegaconf import DictConfig, OmegaConf

from datasets.harmony_dataset import iter_split_loaders
from evaluation import format_console_report, write_report_json
from export.harmony_onnx import export_harmony_onnx
from models.harmony_transformer import build_harmony_transformer, count_parameters
from evaluation.tracking import BestMetricTracker
from training import CheckpointManager, create_logger, seed_everything
from training.harmony_trainer import HarmonyTrainer, HarmonyTrainerConfig

log = logging.getLogger(__name__)


@hydra.main(version_base=None, config_path="configs", config_name="config")
def main(cfg: DictConfig) -> None:
    logging.basicConfig(level=logging.INFO)
    seed_everything(int(cfg.seed))

    if str(cfg.model.name) != "harmony_transformer":
        raise SystemExit(
            f"train.py expects model.name=harmony_transformer (got {cfg.model.name}). "
            "Use configs/config.yaml defaults or pass model=harmony_transformer."
        )

    run_dir = Path(HydraConfig.get().runtime.output_dir)
    logger = create_logger(cfg, run_dir)
    logger.log_config(cfg)

    vocab, loaders = iter_split_loaders(
        cfg.data.root,
        batch_size=int(cfg.data.batch_size),
        max_length=int(cfg.data.get("max_length", 64)),
        num_workers=int(cfg.data.get("num_workers", 0)),
    )
    vocab_path = run_dir / "harmony_vocab.json"
    vocab_path.write_text(json.dumps(vocab.to_json(), indent=2) + "\n", encoding="utf-8")
    log.info("Harmony vocab size=%s written to %s", len(vocab), vocab_path)

    model = build_harmony_transformer(cfg, vocab_size=len(vocab), pad_id=vocab.pad_id)
    params = count_parameters(model)
    log.info("HarmonyTransformer parameters: %s", params)

    ckpt = CheckpointManager(
        directory=run_dir / str(cfg.trainer.checkpoint.dir),
        filename_pattern=str(cfg.trainer.checkpoint.filename),
        save_last=bool(cfg.trainer.checkpoint.save_last),
    )
    best_tracker = BestMetricTracker(
        run_dir / str(cfg.trainer.checkpoint.dir),
        custom_metric=cfg.trainer.get("best_custom_metric"),
        custom_higher_is_better=True,
    )

    trainer_cfg = HarmonyTrainerConfig(
        max_epochs=int(cfg.trainer.max_epochs),
        lr=float(cfg.trainer.get("lr", 3e-4)),
        weight_decay=float(cfg.trainer.get("weight_decay", 0.01)),
        grad_clip=float(cfg.trainer.get("gradient_clip_val", 1.0)),
        warmup_steps=int(cfg.trainer.get("warmup_steps", 50)),
        early_stopping_patience=int(cfg.trainer.get("early_stopping_patience", 5)),
        device=str(cfg.device),
        log_every_n_steps=int(cfg.trainer.get("log_every_n_steps", 10)),
    )

    trainer = HarmonyTrainer(
        model=model,
        train_loader=loaders["train"],
        val_loader=loaders.get("validation"),
        logger=logger,
        checkpoint=ckpt,
        best_tracker=best_tracker,
        config=trainer_cfg,
    )
    result = trainer.fit()
    log.info("Training finished: %s", {k: result[k] for k in ("stopped_epoch", "best")})

    # Final validation report
    report = trainer.validate()
    log.info("\n%s", format_console_report(report))
    write_report_json(report, run_dir / "evaluation_report.json")

    if bool(cfg.get("export_onnx", True)):
        # Reload best validation loss weights when available
        best_loss = run_dir / str(cfg.trainer.checkpoint.dir) / "best_validation_loss.pt"
        if best_loss.is_file():
            payload = torch_load(best_loss)
            model.load_state_dict(payload["model_state"])
            log.info("Loaded best_validation_loss checkpoint for ONNX export")
        onnx_path = export_harmony_onnx(
            model,
            run_dir / "export" / "harmony_transformer_v0.onnx",
            sequence_length=min(64, int(cfg.model.get("max_seq_len", 128))),
        )
        log.info("Exported ONNX: %s", onnx_path)

    (run_dir / "train_result.json").write_text(
        json.dumps(
            {
                "result": result,
                "params": params,
                "config": OmegaConf.to_container(cfg, resolve=True),
            },
            indent=2,
            default=str,
        )
        + "\n",
        encoding="utf-8",
    )
    logger.close()


def torch_load(path: Path):
    import torch

    return torch.load(path, map_location="cpu", weights_only=False)


if __name__ == "__main__":
    main()
