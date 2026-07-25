"""Project Foundation Model training loop (causal LM + control conditioning)."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import torch
import torch.nn.functional as F
from torch import nn
from torch.optim import AdamW
from torch.optim.lr_scheduler import CosineAnnealingLR, LinearLR, SequentialLR
from torch.utils.data import DataLoader
from tqdm import tqdm

from evaluation.metrics import MetricBatch, default_metric_registry
from evaluation.report import EvaluationReport, MetricValue
from evaluation.tracking import BestMetricTracker
from training.checkpoint import CheckpointManager
from training.harmony_trainer import TrainState
from training.logging import TrainLogger


@dataclass
class ProjectFoundationTrainerConfig:
    max_epochs: int = 10
    lr: float = 3e-4
    weight_decay: float = 0.01
    grad_clip: float = 1.0
    warmup_steps: int = 50
    early_stopping_patience: int = 5
    device: str = "cpu"
    log_every_n_steps: int = 10


@dataclass
class ProjectFoundationTrainer:
    model: nn.Module
    train_loader: DataLoader[Any]
    val_loader: DataLoader[Any] | None
    logger: TrainLogger
    checkpoint: CheckpointManager
    best_tracker: BestMetricTracker
    config: ProjectFoundationTrainerConfig = field(
        default_factory=ProjectFoundationTrainerConfig
    )
    state: TrainState = field(default_factory=TrainState)

    def __post_init__(self) -> None:
        self.device = torch.device(self.config.device)
        self.model.to(self.device)
        self.optimizer = AdamW(
            self.model.parameters(),
            lr=self.config.lr,
            weight_decay=self.config.weight_decay,
        )
        total_steps = max(1, self.config.max_epochs * max(1, len(self.train_loader)))
        warmup = min(self.config.warmup_steps, max(1, total_steps // 10))
        warmup_sched = LinearLR(
            self.optimizer, start_factor=0.1, end_factor=1.0, total_iters=warmup
        )
        cosine = CosineAnnealingLR(
            self.optimizer,
            T_max=max(1, total_steps - warmup),
            eta_min=self.config.lr * 0.1,
        )
        self.scheduler = SequentialLR(
            self.optimizer,
            schedulers=[warmup_sched, cosine],
            milestones=[warmup],
        )

    def _step_loss(
        self, batch: dict[str, Any]
    ) -> tuple[torch.Tensor, dict[str, float]]:
        input_ids = batch["input_ids"].to(self.device)
        labels = batch["labels"].to(self.device)
        attention_mask = batch["attention_mask"].to(self.device)
        control = batch["control"].to(self.device)

        out = self.model(input_ids, attention_mask, control=control)
        logits = out["logits"]

        # Shift for next-token prediction
        shift_logits = logits[:, :-1, :].contiguous()
        shift_labels = labels[:, 1:].contiguous()
        loss = F.cross_entropy(
            shift_logits.reshape(-1, shift_logits.size(-1)),
            shift_labels.reshape(-1),
            ignore_index=-100,
        )
        with torch.no_grad():
            valid = shift_labels.ne(-100)
            if valid.any():
                pred = shift_logits.argmax(dim=-1)
                acc = (pred.eq(shift_labels) & valid).float().sum() / valid.float().sum()
                top1 = float(acc.item())
            else:
                top1 = float("nan")
        return loss, {"loss": float(loss.item()), "top_1_accuracy": top1}

    def train_epoch(self) -> dict[str, float]:
        self.model.train()
        total_loss = 0.0
        steps = 0
        pbar = tqdm(
            self.train_loader, desc=f"train epoch {self.state.epoch}", leave=False
        )
        for batch in pbar:
            self.optimizer.zero_grad(set_to_none=True)
            loss, metrics = self._step_loss(batch)
            loss.backward()
            if self.config.grad_clip > 0:
                torch.nn.utils.clip_grad_norm_(
                    self.model.parameters(), self.config.grad_clip
                )
            self.optimizer.step()
            self.scheduler.step()
            self.state.global_step += 1
            total_loss += metrics["loss"]
            steps += 1
            pbar.set_postfix(loss=f"{metrics['loss']:.4f}")

            if self.state.global_step % self.config.log_every_n_steps == 0:
                self.logger.log_metrics(
                    {
                        "train/loss": metrics["loss"],
                        "train/top_1_accuracy": metrics["top_1_accuracy"],
                        "train/lr": float(self.optimizer.param_groups[0]["lr"]),
                    },
                    step=self.state.global_step,
                )
        return {"loss": total_loss / max(1, steps)}

    @torch.no_grad()
    def validate(self) -> EvaluationReport:
        if self.val_loader is None:
            return EvaluationReport(
                split="validation",
                batches=0,
                sequences=0,
                tokens=0,
                metrics={},
                metadata={"skipped": True},
            )

        self.model.eval()
        registry = default_metric_registry(include_music_placeholders=False)
        registry.reset_all()
        batches = 0
        sequences = 0
        tokens = 0

        for batch in tqdm(self.val_loader, desc="validation", leave=False):
            input_ids = batch["input_ids"].to(self.device)
            labels = batch["labels"].to(self.device)
            attention_mask = batch["attention_mask"].to(self.device)
            control = batch["control"].to(self.device)
            logits = self.model(input_ids, attention_mask, control=control)["logits"]

            shift_logits = logits[:, :-1, :].contiguous()
            shift_labels = labels[:, 1:].contiguous()
            flat_logits = shift_logits.reshape(-1, shift_logits.size(-1))
            flat_labels = shift_labels.reshape(-1)
            mask = flat_labels.ne(-100)
            metric_batch = MetricBatch(
                logits=flat_logits[mask],
                targets=flat_labels[mask],
                input_ids=input_ids,
                attention_mask=attention_mask,
                full_logits=logits,
            )
            registry.update_all(metric_batch)
            batches += 1
            sequences += int(input_ids.size(0))
            tokens += int(mask.sum().item())

        computed = registry.compute_all()
        details = [
            MetricValue(
                name=name,
                value=computed[name],
                higher_is_better=metric.higher_is_better,
                category=getattr(metric, "category", "core"),
            )
            for name, metric in registry.items()
        ]
        return EvaluationReport(
            split="validation",
            batches=batches,
            sequences=sequences,
            tokens=tokens,
            metrics=computed,
            metric_details=details,
            music_metrics={},
            metadata={},
        )

    def fit(self) -> dict[str, Any]:
        history: list[dict[str, Any]] = []
        for epoch in range(1, self.config.max_epochs + 1):
            self.state.epoch = epoch
            train_metrics = self.train_epoch()
            val_report = self.validate()
            val_loss = val_report.metrics.get("cross_entropy", float("nan"))

            self.logger.log_metrics(
                {
                    "epoch/train_loss": train_metrics["loss"],
                    **{
                        f"epoch/val_{k}": v
                        for k, v in val_report.metrics.items()
                        if isinstance(v, float) and not math.isnan(v)
                    },
                },
                step=epoch,
            )

            self.checkpoint.save(
                epoch=epoch,
                model_state=self.model.state_dict(),
                optimizer_state=self.optimizer.state_dict(),
                metadata={
                    "train_loss": train_metrics["loss"],
                    "val_metrics": val_report.metrics,
                },
            )
            improved = self.best_tracker.update(
                val_report,
                epoch=epoch,
                model_state=self.model.state_dict(),
            )

            history.append(
                {
                    "epoch": epoch,
                    "train_loss": train_metrics["loss"],
                    "val_metrics": val_report.metrics,
                    "improved": improved,
                }
            )

            if val_loss == val_loss and val_loss < self.state.best_val_loss:
                self.state.best_val_loss = val_loss
                self.state.epochs_without_improvement = 0
            else:
                self.state.epochs_without_improvement += 1

            if (
                self.config.early_stopping_patience > 0
                and self.state.epochs_without_improvement
                >= self.config.early_stopping_patience
            ):
                break

        # Persist arrangement benchmark snapshot for this training run
        try:
            from benchmarks.producer_brain_benchmark import run_benchmark

            ckpt_dir = Path(self.checkpoint.directory)
            candidates = [
                ckpt_dir / "best_validation_loss.pt",
                ckpt_dir / "best_top_1_accuracy.pt",
                ckpt_dir / "last.pt",
            ]
            ckpt = next((p for p in candidates if p.is_file()), None)
            bench_dir = ckpt_dir.parent / "benchmarks"
            run_benchmark(
                checkpoint=ckpt,
                out_dir=bench_dir,
                device=str(self.device),
                run_id=f"epoch{self.state.epoch}",
            )
        except Exception as exc:  # noqa: BLE001
            self.logger.log_metrics(
                {"benchmark/error": 1.0},
                step=self.state.epoch,
            )
            print(f"[PFM] arrangement benchmark skipped: {exc}")

        return {
            "history": history,
            "best": self.best_tracker.summary(),
            "global_step": self.state.global_step,
            "stopped_epoch": self.state.epoch,
        }
