"""
Harmony Transformer v0 — small causal Transformer for next-chord prediction.

Research prototype. Not a song / melody / audio generator.
"""

from __future__ import annotations

import math
from typing import Any

import torch
from omegaconf import DictConfig
from torch import nn


class HarmonyTransformer(nn.Module):
    """
    Decoder-only style Transformer using ``nn.TransformerEncoder`` + causal mask.

    Defaults (~research prototype):
      n_layers=6, d_model=256, n_heads=8, learned positional embeddings
    """

    def __init__(
        self,
        vocab_size: int,
        *,
        d_model: int = 256,
        n_heads: int = 8,
        n_layers: int = 6,
        dim_feedforward: int = 1024,
        dropout: float = 0.1,
        max_seq_len: int = 128,
        pad_id: int = 0,
    ) -> None:
        super().__init__()
        if d_model % n_heads != 0:
            raise ValueError("d_model must be divisible by n_heads")

        self.vocab_size = vocab_size
        self.d_model = d_model
        self.n_heads = n_heads
        self.n_layers = n_layers
        self.max_seq_len = max_seq_len
        self.pad_id = pad_id

        self.token_embed = nn.Embedding(vocab_size, d_model, padding_idx=pad_id)
        self.pos_embed = nn.Embedding(max_seq_len, d_model)
        self.embed_dropout = nn.Dropout(dropout)

        layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=n_heads,
            dim_feedforward=dim_feedforward,
            dropout=dropout,
            batch_first=True,
            activation="gelu",
            norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(
            layer,
            num_layers=n_layers,
            enable_nested_tensor=False,
        )
        self.norm = nn.LayerNorm(d_model)
        self.lm_head = nn.Linear(d_model, vocab_size, bias=False)
        # Weight tying
        self.lm_head.weight = self.token_embed.weight

        self._reset_parameters()

    def _reset_parameters(self) -> None:
        nn.init.normal_(self.token_embed.weight, mean=0.0, std=0.02)
        if self.pad_id is not None:
            with torch.no_grad():
                self.token_embed.weight[self.pad_id].zero_()
        nn.init.normal_(self.pos_embed.weight, mean=0.0, std=0.02)

    def _causal_mask(self, seq_len: int, device: torch.device) -> torch.Tensor:
        # True = masked (disallowed) for nn.TransformerEncoder when using bool mask
        return torch.triu(
            torch.ones(seq_len, seq_len, device=device, dtype=torch.bool),
            diagonal=1,
        )

    def forward(
        self,
        input_ids: torch.Tensor,
        attention_mask: torch.Tensor | None = None,
        **kwargs: Any,
    ) -> dict[str, torch.Tensor]:
        del kwargs
        bsz, seq_len = input_ids.shape
        if seq_len > self.max_seq_len:
            raise ValueError(
                f"Sequence length {seq_len} exceeds max_seq_len {self.max_seq_len}"
            )

        positions = torch.arange(seq_len, device=input_ids.device).unsqueeze(0)
        x = self.token_embed(input_ids) * math.sqrt(self.d_model)
        x = x + self.pos_embed(positions)
        x = self.embed_dropout(x)

        causal = self._causal_mask(seq_len, input_ids.device)
        key_padding: torch.Tensor | None = None
        if attention_mask is not None:
            # True where padding (ignore)
            key_padding = attention_mask == 0

        hidden = self.encoder(
            x,
            mask=causal,
            src_key_padding_mask=key_padding,
        )
        hidden = self.norm(hidden)
        logits = self.lm_head(hidden)
        return {"logits": logits, "hidden": hidden}


def build_harmony_transformer(
    cfg: DictConfig,
    *,
    vocab_size: int,
    pad_id: int,
) -> HarmonyTransformer:
    m = cfg.model
    return HarmonyTransformer(
        vocab_size,
        d_model=int(m.get("d_model", 256)),
        n_heads=int(m.get("n_heads", 8)),
        n_layers=int(m.get("n_layers", 6)),
        dim_feedforward=int(m.get("dim_feedforward", 1024)),
        dropout=float(m.get("dropout", 0.1)),
        max_seq_len=int(m.get("max_seq_len", 128)),
        pad_id=pad_id,
    )


def count_parameters(model: nn.Module) -> dict[str, int]:
    total = sum(p.numel() for p in model.parameters())
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    return {"total": total, "trainable": trainable}
