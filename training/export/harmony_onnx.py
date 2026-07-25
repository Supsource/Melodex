"""ONNX export for Harmony Transformer v0."""

from __future__ import annotations

from pathlib import Path

import torch

from models.harmony_transformer import HarmonyTransformer


def export_harmony_onnx(
    model: HarmonyTransformer,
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
        def __init__(self, inner: HarmonyTransformer) -> None:
            super().__init__()
            self.inner = inner

        def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
            return self.inner(input_ids, attention_mask)["logits"]

    wrapped = _Wrapper(model)
    # Prefer the legacy exporter (dynamo=False) so training does not require onnxscript.
    torch.onnx.export(
        wrapped,
        (dummy_ids, dummy_mask),
        str(output),
        input_names=["input_ids", "attention_mask"],
        output_names=["logits"],
        dynamic_axes={
            "input_ids": {0: "batch", 1: "time"},
            "attention_mask": {0: "batch", 1: "time"},
            "logits": {0: "batch", 1: "time", 2: "vocab"},
        },
        opset_version=opset,
        dynamo=False,
    )
    return output
