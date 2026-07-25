#!/usr/bin/env python3
"""Export Harmony Transformer v0 to ONNX."""

from __future__ import annotations

import json
import logging
from pathlib import Path

import hydra
import torch
from hydra.core.hydra_config import HydraConfig
from omegaconf import DictConfig

from datasets.harmony_dataset import HarmonyVocab, resolve_harmony_documents
from export.harmony_onnx import export_harmony_onnx
from models.harmony_transformer import build_harmony_transformer
from training import seed_everything

log = logging.getLogger(__name__)


@hydra.main(version_base=None, config_path="configs", config_name="config")
def main(cfg: DictConfig) -> None:
    logging.basicConfig(level=logging.INFO)
    seed_everything(int(cfg.seed))

    docs = resolve_harmony_documents(cfg.data.root)
    vocab = HarmonyVocab.from_chords([c for d in docs for c in d.chords])
    model = build_harmony_transformer(cfg, vocab_size=len(vocab), pad_id=vocab.pad_id)

    ckpt = cfg.get("checkpoint_path")
    if ckpt:
        payload = torch.load(str(ckpt), map_location="cpu", weights_only=False)
        model.load_state_dict(payload["model_state"])
        log.info("Loaded checkpoint %s", ckpt)

    run_dir = Path(HydraConfig.get().runtime.output_dir)
    out = export_harmony_onnx(
        model,
        run_dir / "export" / "harmony_transformer_v0.onnx",
        sequence_length=min(64, int(cfg.model.get("max_seq_len", 128))),
    )
    (run_dir / "harmony_vocab.json").write_text(
        json.dumps(vocab.to_json(), indent=2) + "\n", encoding="utf-8"
    )
    log.info("Exported %s", out)


if __name__ == "__main__":
    main()
