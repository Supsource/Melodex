"""Melodex AI dataset loading — Dataset Builder artifacts + HarmonyDataset."""

from .builder_dataset import (
    BuilderDataset,
    BuilderDatasetPaths,
    load_builder_artifact,
    resolve_dataset_paths,
)
from .collate import collate_sequences
from .dataloaders import create_dataloader
from .harmony_dataset import (
    HarmonyDataset,
    HarmonyDocument,
    HarmonyVocab,
    collate_harmony,
    iter_split_loaders,
    resolve_harmony_documents,
)
from .types import PackedSequence, TokenShard, TrainingDatasetArtifact

__all__ = [
    "BuilderDataset",
    "BuilderDatasetPaths",
    "HarmonyDataset",
    "HarmonyDocument",
    "HarmonyVocab",
    "PackedSequence",
    "TokenShard",
    "TrainingDatasetArtifact",
    "collate_harmony",
    "collate_sequences",
    "create_dataloader",
    "iter_split_loaders",
    "load_builder_artifact",
    "resolve_dataset_paths",
    "resolve_harmony_documents",
]
