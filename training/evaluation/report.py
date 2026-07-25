"""Evaluation report types."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class MetricValue:
    name: str
    value: float
    higher_is_better: bool
    category: str = "core"
    notes: str | None = None


@dataclass
class EvaluationReport:
    """Machine-readable evaluation result for Melodex symbolic models."""

    split: str
    batches: int
    sequences: int
    tokens: int
    metrics: dict[str, float]
    metric_details: list[MetricValue] = field(default_factory=list)
    music_metrics: dict[str, float | None] = field(default_factory=dict)
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "split": self.split,
            "batches": self.batches,
            "sequences": self.sequences,
            "tokens": self.tokens,
            "metrics": dict(sorted(self.metrics.items())),
            "metric_details": [asdict(m) for m in self.metric_details],
            "music_metrics": dict(sorted(self.music_metrics.items())),
            "metadata": self.metadata,
        }

    @property
    def cross_entropy(self) -> float | None:
        return self.metrics.get("cross_entropy")

    @property
    def perplexity(self) -> float | None:
        return self.metrics.get("perplexity")

    @property
    def loss(self) -> float | None:
        """Alias used by checkpoint tracking (validation loss = CE)."""
        return self.cross_entropy
