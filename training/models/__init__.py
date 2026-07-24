"""Melodex model package — Harmony Transformer v0 + placeholder scaffold."""

from .harmony_transformer import (
    HarmonyTransformer,
    build_harmony_transformer,
    count_parameters,
)
from .placeholder import PlaceholderModel, build_placeholder_model

__all__ = [
    "HarmonyTransformer",
    "PlaceholderModel",
    "build_harmony_transformer",
    "build_placeholder_model",
    "count_parameters",
]
