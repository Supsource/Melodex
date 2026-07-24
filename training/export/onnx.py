"""ONNX export for the placeholder module (sanity check wiring)."""

from __future__ import annotations

from pathlib import Path

import torch

from models.placeholder import PlaceholderModel


def export_placeholder_onnx(
    model: PlaceholderModel,
    output_path: str | Path,
    *,
    sequence_length: int = 64,
    opset: int = 17,
) -> Path:
    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    model.eval()
    dummy_ids = torch.zeros(1, sequence_length, dtype=torch.long)
    dummy_mask = torch.ones(1, sequence_length, dtype=torch.long)

    class _Wrapper(torch.nn.Module):
        def __init__(self, inner: PlaceholderModel) -> None:
            super().__init__()
            self.inner = inner

        def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
            return self.inner(input_ids, attention_mask)["logits"]

    wrapped = _Wrapper(model)
    torch.onnx.export(
        wrapped,
        (dummy_ids, dummy_mask),
        str(output),
        input_names=["input_ids", "attention_mask"],
        output_names=["logits"],
        dynamic_axes={
            "input_ids": {0: "batch", 1: "time"},
            "attention_mask": {0: "batch", 1: "time"},
            "logits": {0: "batch", 1: "time"},
        },
        opset_version=opset,
    )
    return output
