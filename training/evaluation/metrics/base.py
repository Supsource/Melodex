"""Metric interfaces and registry."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol, runtime_checkable

import torch


@dataclass
class MetricBatch:
    """Aligned next-token prediction tensors for metric computation."""

    logits: torch.Tensor  # [N, V] flattened valid positions
    targets: torch.Tensor  # [N]
    # Optional raw (pre-shift) tensors for music metrics
    input_ids: torch.Tensor | None = None
    attention_mask: torch.Tensor | None = None
    full_logits: torch.Tensor | None = None  # [B, T, V]


@runtime_checkable
class Metric(Protocol):
    name: str
    higher_is_better: bool
    category: str

    def reset(self) -> None: ...

    def update(self, batch: MetricBatch) -> None: ...

    def compute(self) -> float: ...


class MetricRegistry:
    """Extensible registry for evaluation metrics."""

    def __init__(self) -> None:
        self._metrics: dict[str, Metric] = {}

    def register(self, metric: Metric, *, replace: bool = False) -> None:
        if metric.name in self._metrics and not replace:
            raise ValueError(f"Metric already registered: {metric.name}")
        self._metrics[metric.name] = metric

    def unregister(self, name: str) -> None:
        self._metrics.pop(name, None)

    def get(self, name: str) -> Metric:
        return self._metrics[name]

    def has(self, name: str) -> bool:
        return name in self._metrics

    def names(self) -> list[str]:
        return sorted(self._metrics.keys())

    def items(self) -> list[tuple[str, Metric]]:
        return sorted(self._metrics.items(), key=lambda kv: kv[0])

    def reset_all(self) -> None:
        for metric in self._metrics.values():
            metric.reset()

    def update_all(self, batch: MetricBatch) -> None:
        for metric in self._metrics.values():
            metric.update(batch)

    def compute_all(self) -> dict[str, float]:
        return {name: metric.compute() for name, metric in self.items()}
