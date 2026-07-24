"""Core language-modeling metrics: CE, perplexity, top-k accuracy."""

from __future__ import annotations

import math

import torch
import torch.nn.functional as F

from .base import MetricBatch


class _AccumMetric:
    category = "core"

    def __init__(self, name: str, *, higher_is_better: bool) -> None:
        self.name = name
        self.higher_is_better = higher_is_better
        self.reset()

    def reset(self) -> None:
        self._total = 0.0
        self._count = 0

    def compute(self) -> float:
        if self._count == 0:
            return float("nan")
        return float(self._total / self._count)


class CrossEntropyMetric(_AccumMetric):
    def __init__(self) -> None:
        super().__init__("cross_entropy", higher_is_better=False)

    def update(self, batch: MetricBatch) -> None:
        if batch.targets.numel() == 0:
            return
        loss = F.cross_entropy(batch.logits, batch.targets, reduction="sum")
        self._total += float(loss.item())
        self._count += int(batch.targets.numel())


class PerplexityMetric:
    """exp(cross_entropy) computed from the same CE accumulator pattern."""

    name = "perplexity"
    higher_is_better = False
    category = "core"

    def __init__(self) -> None:
        self._ce = CrossEntropyMetric()

    def reset(self) -> None:
        self._ce.reset()

    def update(self, batch: MetricBatch) -> None:
        self._ce.update(batch)

    def compute(self) -> float:
        ce = self._ce.compute()
        if math.isnan(ce):
            return float("nan")
        # Clamp to avoid overflow in synthetic random-logit cases
        return float(math.exp(min(ce, 100.0)))


class TopKAccuracyMetric(_AccumMetric):
    def __init__(self, k: int) -> None:
        if k < 1:
            raise ValueError("k must be >= 1")
        self.k = k
        super().__init__(f"top_{k}_accuracy", higher_is_better=True)

    def update(self, batch: MetricBatch) -> None:
        if batch.targets.numel() == 0:
            return
        k = min(self.k, batch.logits.size(-1))
        topk = torch.topk(batch.logits, k=k, dim=-1).indices
        correct = topk.eq(batch.targets.unsqueeze(-1)).any(dim=-1).float()
        self._total += float(correct.sum().item())
        self._count += int(batch.targets.numel())


def create_core_metrics() -> list[object]:
    return [
        CrossEntropyMetric(),
        PerplexityMetric(),
        TopKAccuracyMetric(1),
        TopKAccuracyMetric(5),
    ]
