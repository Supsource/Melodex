"""Track best validation metrics for checkpoint selection."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

import torch

from .report import EvaluationReport


@dataclass
class BestMetricState:
    name: str
    value: float
    higher_is_better: bool
    epoch: int
    path: str | None = None


@dataclass
class BestMetricTracker:
    """
    Tracks best validation loss, perplexity, and optional custom metrics.

    Integrates with :class:`training.checkpoint.CheckpointManager` by writing
    dedicated ``best_*.pt`` files when improvements occur.
    """

    directory: Path
    custom_metric: str | None = None
    custom_higher_is_better: bool = True
    _best: dict[str, BestMetricState] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.directory = Path(self.directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        self._state_path = self.directory / "best_metrics.json"
        self._load()

    def _load(self) -> None:
        if not self._state_path.is_file():
            return
        raw = json.loads(self._state_path.read_text(encoding="utf-8"))
        for name, payload in raw.items():
            self._best[name] = BestMetricState(**payload)

    def _save_state(self) -> None:
        payload = {
            name: {
                "name": state.name,
                "value": state.value,
                "higher_is_better": state.higher_is_better,
                "epoch": state.epoch,
                "path": state.path,
            }
            for name, state in sorted(self._best.items())
        }
        self._state_path.write_text(
            json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8"
        )

    def _is_better(self, name: str, value: float, higher_is_better: bool) -> bool:
        if value != value:  # NaN
            return False
        current = self._best.get(name)
        if current is None:
            return True
        if higher_is_better:
            return value > current.value
        return value < current.value

    def update(
        self,
        report: EvaluationReport,
        *,
        epoch: int,
        model_state: dict[str, Any] | None = None,
        save_fn: Callable[[str, dict[str, Any]], Path] | None = None,
    ) -> dict[str, bool]:
        """
        Update best-metric trackers from an evaluation report.

        ``save_fn(tag, payload)`` optionally persists a checkpoint; when omitted,
        only JSON state is updated.
        """
        improved: dict[str, bool] = {}

        candidates: list[tuple[str, float | None, bool]] = [
            ("validation_loss", report.loss, False),
            ("perplexity", report.perplexity, False),
        ]
        if self.custom_metric:
            custom_val = report.metrics.get(self.custom_metric)
            if custom_val is None and self.custom_metric in report.music_metrics:
                raw = report.music_metrics[self.custom_metric]
                custom_val = float("nan") if raw is None else float(raw)
            candidates.append(
                (f"custom_{self.custom_metric}", custom_val, self.custom_higher_is_better)
            )

        for key, value, higher in candidates:
            if value is None:
                improved[key] = False
                continue
            better = self._is_better(key, float(value), higher)
            improved[key] = better
            if not better:
                continue

            path: str | None = None
            if model_state is not None:
                payload = {
                    "epoch": epoch,
                    "model_state": model_state,
                    "metric_name": key,
                    "metric_value": float(value),
                    "report": report.to_dict(),
                }
                ckpt_path = self.directory / f"best_{key}.pt"
                torch.save(payload, ckpt_path)
                path = str(ckpt_path)
                if save_fn is not None:
                    saved = save_fn(key, payload)
                    path = str(saved)

            self._best[key] = BestMetricState(
                name=key,
                value=float(value),
                higher_is_better=higher,
                epoch=epoch,
                path=path,
            )

        self._save_state()
        return improved

    def best(self, name: str) -> BestMetricState | None:
        return self._best.get(name)

    def summary(self) -> dict[str, Any]:
        return {
            name: {
                "value": state.value,
                "epoch": state.epoch,
                "higher_is_better": state.higher_is_better,
                "path": state.path,
            }
            for name, state in sorted(self._best.items())
        }
