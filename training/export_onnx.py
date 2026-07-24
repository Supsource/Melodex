#!/usr/bin/env python3
"""Export placeholder Melodex model to ONNX (scaffold)."""

from __future__ import annotations

import logging
from pathlib import Path

import hydra
from hydra.core.hydra_config import HydraConfig
from omegaconf import DictConfig

from datasets import load_builder_artifact
from export import export_placeholder_onnx
from models import build_placeholder_model
from training import seed_everything

log = logging.getLogger(__name__)


@hydra.main(version_base=None, config_path="configs", config_name="config")
def main(cfg: DictConfig) -> None:
    logging.basicConfig(level=logging.INFO)
    seed_everything(int(cfg.seed))

    artifact = load_builder_artifact(cfg.data.root)
    model = build_placeholder_model(
        cfg,
        vocab_size=artifact.vocab_size_hint,
        pad_id=artifact.pad_id,
    )

    run_dir = Path(HydraConfig.get().runtime.output_dir)
    out = run_dir / "export" / "placeholder.onnx"
    seq_len = int(cfg.data.get("export_sequence_length", 64))
    path = export_placeholder_onnx(model, out, sequence_length=seq_len)
    log.info("Exported placeholder ONNX to %s", path)
    log.warning("This exports the scaffold PlaceholderModel — not a Transformer.")


if __name__ == "__main__":
    main()
