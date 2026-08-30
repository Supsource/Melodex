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
from .tansen_v1 import TansenV1, build_tansen_v1

__all__ = [
    "HarmonyTransformer",
    "PlaceholderModel",
    "ProjectFoundationModel",
    "build_harmony_transformer",
    "build_placeholder_model",
    "TansenV1",
    "build_tansen_v1",
    "build_project_foundation_model",
    "count_parameters",
]
