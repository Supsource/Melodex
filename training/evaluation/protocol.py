"""Protocols for models that plug into the Melodex evaluation framework."""

from __future__ import annotations

from typing import Any, Protocol, runtime_checkable

import torch
from torch import nn


@runtime_checkable
class EvaluableModel(Protocol):
    """
    Any Melodex model that can be evaluated.

    ``forward`` must return a dict containing ``logits`` with shape ``[B, T, V]``
    (token-level predictions). Future Transformers must satisfy this contract.
    """

    def eval(self) -> nn.Module: ...

    def to(self, device: str | torch.device) -> nn.Module: ...

    def forward(
        self,
        input_ids: torch.Tensor,
        attention_mask: torch.Tensor | None = None,
        **kwargs: Any,
    ) -> dict[str, torch.Tensor]: ...


def extract_logits(output: dict[str, torch.Tensor] | torch.Tensor) -> torch.Tensor:
    """Normalize model outputs to a logits tensor."""
    if isinstance(output, torch.Tensor):
        return output
    if "logits" not in output:
        raise KeyError("Model output must contain 'logits'")
    logits = output["logits"]
    if logits.ndim != 3:
        raise ValueError(
            f"Evaluation expects logits shaped [B, T, V], got {tuple(logits.shape)}"
        )
    return logits
