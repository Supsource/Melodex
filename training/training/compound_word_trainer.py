"""PFM v2 — Compound Word training loop (multi-head loss)."""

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

from generation.compound_word import EVENT_PAD, NUM_FIELDS


@dataclass
class CompoundWordTrainerConfig:
    max_epochs: int = 10
    lr: float = 3e-4
    weight_decay: float = 0.01
    grad_clip: float = 1.0
    warmup_steps: int = 50
    early_stopping_patience: int = 5
    device: str = "cpu"
    log_every_n_steps: int = 10


@dataclass
class CompoundWordTrainer:
    model: nn.Module
    train_loader: DataLoader[Any]
    val_loader: DataLoader[Any] | None
    logger: TrainLogger
    checkpoint: CheckpointManager
    best_tracker: BestMetricTracker
    config: CompoundWordTrainerConfig = field(
        default_factory=CompoundWordTrainerConfig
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
        input_ids = batch["input_ids"].to(self.device)     # [B, T, 5]
        labels = batch["labels"].to(self.device)           # [B, T, 5]
        attention_mask = batch["attention_mask"].to(self.device)  # [B, T]
        control = batch["control"].to(self.device)

        out = self.model(input_ids, attention_mask, control=control)
        logits_list = out["logits"]  # list of 5 tensors, each [B, T, vocab_i]

        # Shift for next-token prediction (same as v1)
        total_loss = torch.tensor(0.0, device=self.device)
        n_fields = 0
        for f_idx in range(NUM_FIELDS):
            shift_logits = logits_list[f_idx][:, :-1, :].contiguous()
            shift_labels = labels[:, 1:, f_idx].contiguous()

            # Mask: ignore positions where label == -100
            loss_f = F.cross_entropy(
                shift_logits.reshape(-1, shift_logits.size(-1)),
                shift_labels.reshape(-1),
                ignore_index=-100,
            )
            total_loss = total_loss + loss_f
            n_fields += 1

        loss = total_loss / max(1, n_fields)

        # Accuracy on event_type field (field 0) as a simple metric
        with torch.no_grad():
            shift_logits_0 = logits_list[0][:, :-1, :].contiguous()
            shift_labels_0 = labels[:, 1:, 0].contiguous()
            valid = shift_labels_0.ne(-100)
            if valid.any():
                pred = shift_logits_0.argmax(dim=-1)
                acc = (pred.eq(shift_labels_0) & valid).float().sum() / valid.float().sum()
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
        total_loss = 0.0
        total_acc = 0.0
        batches = 0
        sequences = 0
        tokens = 0

        for batch in tqdm(self.val_loader, desc="validation", leave=False):
            input_ids = batch["input_ids"].to(self.device)
            labels = batch["labels"].to(self.device)
            attention_mask = batch["attention_mask"].to(self.device)
            control = batch["control"].to(self.device)
            out = self.model(input_ids, attention_mask, control=control)
            logits_list = out["logits"]

            # Compute loss same as training
            batch_loss = torch.tensor(0.0, device=self.device)
            for f_idx in range(NUM_FIELDS):
                shift_logits = logits_list[f_idx][:, :-1, :].contiguous()
                shift_labels = labels[:, 1:, f_idx].contiguous()
                loss_f = F.cross_entropy(
                    shift_logits.reshape(-1, shift_logits.size(-1)),
                    shift_labels.reshape(-1),
                    ignore_index=-100,
                )
                batch_loss = batch_loss + loss_f
            batch_loss = batch_loss / NUM_FIELDS

            # Accuracy on event_type
            shift_logits_0 = logits_list[0][:, :-1, :].contiguous()
            shift_labels_0 = labels[:, 1:, 0].contiguous()
            valid = shift_labels_0.ne(-100)
            if valid.any():
                pred = shift_logits_0.argmax(dim=-1)
                acc = (pred.eq(shift_labels_0) & valid).float().sum() / valid.float().sum()
                total_acc += float(acc.item())

            total_loss += float(batch_loss.item())
            batches += 1
            sequences += int(input_ids.size(0))
            tokens += int(valid.sum().item())

        avg_loss = total_loss / max(1, batches)
        avg_acc = total_acc / max(1, batches)

        metrics = {
            "cross_entropy": avg_loss,
            "top_1_accuracy": avg_acc,
        }
        details = [
            MetricValue(name="cross_entropy", value=avg_loss, higher_is_better=False, category="core"),
            MetricValue(name="top_1_accuracy", value=avg_acc, higher_is_better=True, category="core"),
        ]
        return EvaluationReport(
            split="validation",
            batches=batches,
            sequences=sequences,
            tokens=tokens,
            metrics=metrics,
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

        return {
            "history": history,
            "best": self.best_tracker.summary(),
            "global_step": self.state.global_step,
            "stopped_epoch": self.state.epoch,
        }
