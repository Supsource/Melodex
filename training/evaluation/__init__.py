"""Evaluation scaffolding — metrics land with the model milestone."""

from .runner import EvaluationSummary, evaluate_dataloader

__all__ = ["EvaluationSummary", "evaluate_dataloader"]
