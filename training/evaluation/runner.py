"""
Evaluation runner: evaluate(model, dataset) → EvaluationReport.

Does not train models. Does not generate music.
"""

from __future__ import annotations

from typing import Any, Iterable

import torch
from torch.utils.data import DataLoader, Dataset

from datasets.collate import collate_sequences

from .metrics import MetricBatch, MetricRegistry, default_metric_registry
from .protocol import EvaluableModel, extract_logits
from .report import EvaluationReport, MetricValue


def _as_dataloader(
    dataset: Dataset[Any] | DataLoader[Any],
    *,
    batch_size: int,
) -> DataLoader[Any]:
    if isinstance(dataset, DataLoader):
        return dataset
    return DataLoader(
        dataset,
        batch_size=batch_size,
        shuffle=False,
        collate_fn=collate_sequences,
    )


def prepare_metric_batch(
    logits: torch.Tensor,
    input_ids: torch.Tensor,
    attention_mask: torch.Tensor | None,
    *,
    pad_id: int = 0,
) -> MetricBatch:
    """
    Build next-token prediction tensors.

    logits: [B, T, V] predicting token at each position.
    targets: input_ids[:, 1:] compared to logits[:, :-1]
    """
    if logits.ndim != 3:
        raise ValueError(f"Expected [B, T, V] logits, got {tuple(logits.shape)}")
    if input_ids.shape[:2] != logits.shape[:2]:
        raise ValueError(
            f"input_ids shape {tuple(input_ids.shape)} incompatible with "
            f"logits {tuple(logits.shape)}"
        )

    pred_logits = logits[:, :-1, :].contiguous()
    targets = input_ids[:, 1:].contiguous()

    if attention_mask is None:
        mask = targets.ne(pad_id)
    else:
        # Target position is valid if the *target* token is non-pad / masked-in.
        mask = attention_mask[:, 1:].bool() & targets.ne(pad_id)

    flat_logits = pred_logits.reshape(-1, pred_logits.size(-1))
    flat_targets = targets.reshape(-1)
    flat_mask = mask.reshape(-1)

    return MetricBatch(
        logits=flat_logits[flat_mask],
        targets=flat_targets[flat_mask],
        input_ids=input_ids,
        attention_mask=attention_mask,
        full_logits=logits,
    )


@torch.no_grad()
def evaluate(
    model: EvaluableModel,
    dataset: Dataset[Any] | DataLoader[Any],
    *,
    split: str = "validation",
    device: str = "cpu",
    batch_size: int = 4,
    max_batches: int | None = None,
    pad_id: int = 0,
    registry: MetricRegistry | None = None,
    include_music_placeholders: bool = True,
    metadata: dict[str, Any] | None = None,
) -> EvaluationReport:
    """
    Evaluate a Melodex model on a Dataset Builder-backed dataset / loader.

    Returns a full :class:`EvaluationReport` with core LM metrics and optional
    music metric placeholders.
    """
    loader = _as_dataloader(dataset, batch_size=batch_size)
    metrics = registry or default_metric_registry(
        include_music_placeholders=include_music_placeholders
    )
    metrics.reset_all()

    model.eval()
    model.to(device)

    batches = 0
    sequences = 0
    tokens = 0

    for batch in loader:
        input_ids = batch["input_ids"].to(device)
        attention_mask = batch.get("attention_mask")
        if attention_mask is not None:
            attention_mask = attention_mask.to(device)

        output = model(input_ids, attention_mask)
        logits = extract_logits(output)
        metric_batch = prepare_metric_batch(
            logits, input_ids, attention_mask, pad_id=pad_id
        )
        metrics.update_all(metric_batch)

        batches += 1
        sequences += int(input_ids.size(0))
        tokens += int(metric_batch.targets.numel())

        if max_batches is not None and batches >= max_batches:
            break

    computed = metrics.compute_all()
    details: list[MetricValue] = []
    core_metrics: dict[str, float] = {}
    music_metrics: dict[str, float | None] = {}

    for name, metric in metrics.items():
        value = computed[name]
        detail = MetricValue(
            name=name,
            value=value,
            higher_is_better=metric.higher_is_better,
            category=getattr(metric, "category", "core"),
            notes=getattr(metric, "notes", None),
        )
        details.append(detail)
        if detail.category == "music":
            music_metrics[name] = None if value != value else value  # NaN → None
        else:
            core_metrics[name] = value

    return EvaluationReport(
        split=split,
        batches=batches,
        sequences=sequences,
        tokens=tokens,
        metrics=core_metrics,
        metric_details=details,
        music_metrics=music_metrics,
        metadata=metadata or {},
    )


# Back-compat alias used by older scaffold code
@torch.no_grad()
def evaluate_dataloader(
    model: EvaluableModel,
    dataloader: DataLoader[Any],
    *,
    device: str = "cpu",
    max_batches: int | None = None,
    pad_id: int = 0,
    split: str = "validation",
) -> EvaluationReport:
    return evaluate(
        model,
        dataloader,
        split=split,
        device=device,
        max_batches=max_batches,
        pad_id=pad_id,
    )
