"""
Non-trainable placeholder module.

Exists so configs, checkpoints, and export scripts have a real `nn.Module`
to wire against before the Transformer milestone.

Produces token-level logits ``[B, T, V]`` so the evaluation framework can
compute CE / perplexity / top-k without a Transformer.
"""

from __future__ import annotations

from typing import Any

import torch
from omegaconf import DictConfig
from torch import nn


class PlaceholderModel(nn.Module):
    """Per-position linear head over embeddings (not a sequence model)."""

    def __init__(self, vocab_size: int, *, pad_id: int = 0, d_model: int = 32) -> None:
        super().__init__()
        self.vocab_size = vocab_size
        self.pad_id = pad_id
        self.d_model = d_model
        self.embed = nn.Embedding(vocab_size, d_model, padding_idx=pad_id)
        self.proj = nn.Linear(d_model, vocab_size)

    def forward(
        self,
        input_ids: torch.Tensor,
        attention_mask: torch.Tensor | None = None,
    ) -> dict[str, torch.Tensor]:
        del attention_mask  # unused by placeholder; kept for EvaluableModel API
        x = self.embed(input_ids)
        logits = self.proj(x)
        return {"logits": logits, "hidden": x}


def build_placeholder_model(
    cfg: DictConfig,
    *,
    vocab_size: int,
    pad_id: int,
) -> PlaceholderModel:
    size = cfg.model.get("vocab_size")
    resolved_vocab = int(size) if size is not None else int(vocab_size)
    resolved_pad = cfg.model.get("pad_id")
    pad = int(resolved_pad) if resolved_pad is not None else int(pad_id)
    return PlaceholderModel(resolved_vocab, pad_id=pad)


def count_parameters(model: nn.Module) -> dict[str, Any]:
    total = sum(p.numel() for p in model.parameters())
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    return {"total": total, "trainable": trainable}
