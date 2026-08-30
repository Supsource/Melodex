"""Metric package exports."""

from .base import Metric, MetricBatch, MetricRegistry
from .core import (
    CrossEntropyMetric,
    PerplexityMetric,
    TopKAccuracyMetric,
    create_core_metrics,
)
from .decoded import document_music_metrics, tes1_role_metrics
from .music import PlaceholderMusicMetric, create_music_metric_placeholders


def default_metric_registry(*, include_music_placeholders: bool = True) -> MetricRegistry:
    registry = MetricRegistry()
    for metric in create_core_metrics():
        registry.register(metric)  # type: ignore[arg-type]
    if include_music_placeholders:
        for metric in create_music_metric_placeholders():
            registry.register(metric)
    return registry


__all__ = [
    "CrossEntropyMetric",
    "Metric",
    "MetricBatch",
    "MetricRegistry",
    "PerplexityMetric",
    "PlaceholderMusicMetric",
    "TopKAccuracyMetric",
    "create_core_metrics",
    "create_music_metric_placeholders",
    "document_music_metrics",
    "tes1_role_metrics",
    "default_metric_registry",
]
