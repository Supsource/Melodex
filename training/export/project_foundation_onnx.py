"""ONNX export for Project Foundation Model v0 (logits only)."""

from __future__ import annotations

from pathlib import Path

import torch

from models.project_foundation import ProjectFoundationModel


def export_project_foundation_onnx(
    model: ProjectFoundationModel,
    output_path: str | Path,
    *,
    sequence_length: int = 64,
    control_dim: int | None = None,
    opset: int = 17,
) -> Path:
    output = Path(output_path)
    output.parent.mkdir(parents=True, exist_ok=True)
    model.eval()
    cdim = control_dim if control_dim is not None else model.control_dim
    dummy_ids = torch.zeros(1, sequence_length, dtype=torch.long)
    dummy_mask = torch.ones(1, sequence_length, dtype=torch.long)
    dummy_ctrl = torch.zeros(1, cdim, dtype=torch.float32)

    class _Wrapper(torch.nn.Module):
        def __init__(self, inner: ProjectFoundationModel) -> None:
            super().__init__()
            self.inner = inner

        def forward(
            self,
            input_ids: torch.Tensor,
            attention_mask: torch.Tensor,
            control: torch.Tensor,
        ) -> torch.Tensor:
            return self.inner(input_ids, attention_mask, control=control)["logits"]

    wrapped = _Wrapper(model)
    torch.onnx.export(
        wrapped,
        (dummy_ids, dummy_mask, dummy_ctrl),
        str(output),
        input_names=["input_ids", "attention_mask", "control"],
        output_names=["logits"],
        dynamic_axes={
            "input_ids": {0: "batch", 1: "time"},
            "attention_mask": {0: "batch", 1: "time"},
            "control": {0: "batch"},
            "logits": {0: "batch", 1: "time", 2: "vocab"},
        },
        opset_version=opset,
        dynamo=False,
    )
    return output
