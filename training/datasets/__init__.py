"""Melodex AI dataset loading — consumes Dataset Builder artifacts."""

from .builder_dataset import (
    BuilderDataset,
    BuilderDatasetPaths,
    load_builder_artifact,
    resolve_dataset_paths,
)
from .collate import collate_sequences
from .dataloaders import create_dataloader
from .types import PackedSequence, TokenShard, TrainingDatasetArtifact

__all__ = [
    "BuilderDataset",
    "BuilderDatasetPaths",
    "PackedSequence",
    "TokenShard",
    "TrainingDatasetArtifact",
    "collate_sequences",
    "create_dataloader",
    "load_builder_artifact",
    "resolve_dataset_paths",
]
