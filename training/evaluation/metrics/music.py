"""
Music-specific metric interfaces.

These are registered as placeholders until token→music decoding is available.
They participate in the registry / reports but return NaN until implemented.
"""

from __future__ import annotations

from .base import MetricBatch


class PlaceholderMusicMetric:
    """Base for music metrics that are not yet computable from type-ids alone."""

    category = "music"
    higher_is_better = True

    def __init__(self, name: str, *, notes: str) -> None:
        self.name = name
        self.notes = notes
        self.reset()

    def reset(self) -> None:
        self._seen = 0

    def update(self, batch: MetricBatch) -> None:
        # Keep a touch count so reports show the metric was invoked.
        self._seen += int(batch.targets.numel())

    def compute(self) -> float:
        return float("nan")


def create_music_metric_placeholders() -> list[PlaceholderMusicMetric]:
    return [
        PlaceholderMusicMetric(
            "chord_accuracy",
            notes="Requires chord-token alignment; not yet computable.",
        ),
        PlaceholderMusicMetric(
            "rhythm_accuracy",
            notes="Requires duration/onset decoding; not yet computable.",
        ),
        PlaceholderMusicMetric(
            "note_accuracy",
            notes="Requires pitch-token isolation; use top_1_accuracy for now.",
        ),
        PlaceholderMusicMetric(
            "velocity_accuracy",
            notes="Requires velocity-token isolation; not yet computable.",
        ),
        PlaceholderMusicMetric(
            "timing_accuracy",
            notes="Requires time-token isolation; not yet computable.",
        ),
        PlaceholderMusicMetric(
            "structural_consistency",
            notes="Requires section/track structure checks; not yet computable.",
        ),
    ]
