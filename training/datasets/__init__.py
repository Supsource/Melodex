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
from .project_lm_dataset import (
    ProjectLMDataset,
    collate_project_lm,
    iter_project_lm_loaders,
)
from .types import PackedSequence, TokenShard, TrainingDatasetArtifact

__all__ = [
    "BuilderDataset",
    "BuilderDatasetPaths",
    "HarmonyDataset",
    "HarmonyDocument",
    "HarmonyVocab",
    "PackedSequence",
    "ProjectLMDataset",
    "TokenShard",
    "TrainingDatasetArtifact",
    "collate_harmony",
    "collate_project_lm",
    "collate_sequences",
    "create_dataloader",
    "iter_project_lm_loaders",
    "iter_split_loaders",
    "load_builder_artifact",
    "resolve_dataset_paths",
    "resolve_harmony_documents",
]
