"""Melodex model package — Harmony Transformer + Project Foundation Model v0."""

from .harmony_transformer import (
    HarmonyTransformer,
    build_harmony_transformer,
    count_parameters,
)
from .placeholder import PlaceholderModel, build_placeholder_model
from .project_foundation import (
    ProjectFoundationModel,
    build_project_foundation_model,
)

__all__ = [
    "HarmonyTransformer",
    "PlaceholderModel",
    "ProjectFoundationModel",
    "build_harmony_transformer",
    "build_placeholder_model",
    "build_project_foundation_model",
    "count_parameters",
]
