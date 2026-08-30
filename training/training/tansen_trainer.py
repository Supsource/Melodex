"""Tansen v1 trainer — 8-field TES-1 CE with unused-field / prefix masking."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
import json
import time

import torch
import torch.nn.functional as F
from torch.optim import AdamW
from torch.optim.lr_scheduler import CosineAnnealingLR, LinearLR, SequentialLR
from torch.utils.data import DataLoader
from tqdm import tqdm

from generation.tes1 import EVENT_NOTE, EVENT_PAD, EVENT_REST, NUM_FIELDS
from training.checkpoint import CheckpointManager
from training.harmony_trainer import TrainState
from training.logging import TrainLogger


@dataclass
class TansenTrainerConfig:
    max_epochs: int = 2
    max_steps: int = 0
    lr: float = 3e-4
    weight_decay: float = 0.01
    grad_clip: float = 1.0
    warmup_steps: int = 20
    device: str = "cpu"
    log_every_n_steps: int = 5
    history_path: str | None = None


@dataclass
class TansenTrainer:
    model: torch.nn.Module
    train_loader: DataLoader[Any]
    val_loader: DataLoader[Any] | None
    logger: TrainLogger
    checkpoint: CheckpointManager
    config: TansenTrainerConfig = field(default_factory=TansenTrainerConfig)
    state: TrainState = field(default_factory=TrainState)

    def __post_init__(self) -> None:
        self.device = torch.device(self.config.device)
        self.model.to(self.device)
        self.history: list[dict[str, Any]] = []
        self._history_file = None
        if self.config.history_path:
            p = Path(self.config.history_path)
            p.parent.mkdir(parents=True, exist_ok=True)
            self._history_file = p.open("a", encoding="utf-8")
        self.optimizer = AdamW(
            self.model.parameters(),
            lr=self.config.lr,
            weight_decay=self.config.weight_decay,
        )
        total_steps = max(1, self.config.max_epochs * max(1, len(self.train_loader)))
        if self.config.max_steps:
            total_steps = min(total_steps, self.config.max_steps)
        warmup = min(self.config.warmup_steps, max(1, total_steps // 10))
        warmup_sched = LinearLR(
            self.optimizer, start_factor=0.1, end_factor=1.0, total_iters=warmup
        )
        cosine = CosineAnnealingLR(
            self.optimizer, T_max=max(1, total_steps - warmup), eta_min=self.config.lr * 0.1
        )
        self.scheduler = SequentialLR(
            self.optimizer, schedulers=[warmup_sched, cosine], milestones=[warmup]
        )

    def _masked_labels(self, labels: torch.Tensor) -> torch.Tensor:
        """labels: [B, T, 8]; unused fields → -100 based on event_type."""
        out = labels.clone()
        et = labels[:, :, 0]
        note_like = (et == EVENT_NOTE) | (et == EVENT_REST)
        for f in range(NUM_FIELDS):
            if f == 0:
                continue
            keep = note_like.clone()
            if f == 7:
                keep = torch.zeros_like(note_like)
            out[:, :, f] = torch.where(keep, out[:, :, f], torch.full_like(out[:, :, f], -100))
        pad = labels[:, :, 0] == EVENT_PAD
        out[pad] = -100
        return out

    def _step_loss(self, batch: dict[str, Any]) -> tuple[torch.Tensor, dict[str, float]]:
        input_ids = batch["input_ids"].to(self.device)
        labels = self._masked_labels(batch["labels"].to(self.device))
        attention_mask = batch["attention_mask"].to(self.device)
        control = batch["control"].to(self.device)
        genre_id = batch["genre_id"].to(self.device)
        mood_id = batch["mood_id"].to(self.device)
        key_id = batch["key_id"].to(self.device)
        out = self.model(
            input_ids,
            attention_mask,
            control=control,
            genre_id=genre_id,
            mood_id=mood_id,
            key_id=key_id,
        )
        total = torch.tensor(0.0, device=self.device)
        n_fields = 0
        for f_idx in range(NUM_FIELDS):
            shift_logits = out["logits"][f_idx][:, :-1, :].contiguous()
            shift_labels = labels[:, 1:, f_idx].contiguous()
            loss_f = F.cross_entropy(
                shift_logits.reshape(-1, shift_logits.size(-1)),
                shift_labels.reshape(-1),
                ignore_index=-100,
            )
            if torch.isfinite(loss_f):
                total = total + loss_f
                n_fields += 1
        loss = total / max(1, n_fields)
        with torch.no_grad():
            sl0 = out["logits"][0][:, :-1, :].argmax(dim=-1)
            lab0 = labels[:, 1:, 0]
            valid = lab0.ne(-100)
            acc = (
                float(((sl0.eq(lab0) & valid).float().sum() / valid.float().sum()).item())
                if valid.any()
                else float("nan")
            )
        return loss, {"loss": float(loss.item()), "top_1_accuracy": acc}

    def train_epoch(self) -> dict[str, float]:
        self.model.train()
        total = 0.0
        steps = 0
        t_step = time.perf_counter()
        for batch in tqdm(self.train_loader, desc=f"tansen epoch {self.state.epoch}", leave=True):
            self.optimizer.zero_grad(set_to_none=True)
            loss, metrics = self._step_loss(batch)
            loss.backward()
            if self.config.grad_clip > 0:
                torch.nn.utils.clip_grad_norm_(self.model.parameters(), self.config.grad_clip)
            self.optimizer.step()
            self.scheduler.step()
            self.state.global_step += 1
            total += metrics["loss"]
            steps += 1
            if (
                self.config.log_every_n_steps
                and self.state.global_step % self.config.log_every_n_steps == 0
            ):
                tok = int(batch["attention_mask"].sum().item())
                elapsed = max(1e-6, time.perf_counter() - t_step)
                rec = {
                    "step": self.state.global_step,
                    "epoch": self.state.epoch,
                    "loss": metrics["loss"],
                    "top_1_accuracy": metrics.get("top_1_accuracy"),
                    "tokens": tok,
                    "sec": elapsed,
                    "tokens_per_sec": tok / elapsed,
                    "split": "train",
                }
                self.history.append(rec)
                if self._history_file:
                    self._history_file.write(json.dumps(rec) + "\n")
                    self._history_file.flush()
                self.logger.log_metrics(
                    {"loss": metrics["loss"], "tokens_per_sec": rec["tokens_per_sec"]},
                    step=self.state.global_step,
                )
            t_step = time.perf_counter()
            if self.config.max_steps and self.state.global_step >= self.config.max_steps:
                break
        return {"loss": total / max(1, steps)}

    @torch.no_grad()
    def validate(self) -> dict[str, float]:
        if self.val_loader is None:
            return {}
        self.model.eval()
        total = 0.0
        steps = 0
        for batch in self.val_loader:
            _, metrics = self._step_loss(batch)
            total += metrics["loss"]
            steps += 1
        return {"val_loss": total / max(1, steps)}

    def fit(self) -> dict[str, Any]:
        best = float("inf")
        for epoch in range(self.config.max_epochs):
            self.state.epoch = epoch
            train_m = self.train_epoch()
            val_m = self.validate()
            val_loss = float(val_m.get("val_loss", train_m["loss"]))
            vrec = {
                "step": self.state.global_step,
                "epoch": epoch,
                "loss": val_loss,
                "split": "validation",
            }
            self.history.append(vrec)
            if self._history_file:
                self._history_file.write(json.dumps(vrec) + "\n")
                self._history_file.flush()
            self.logger.log_metrics({**train_m, **val_m}, step=self.state.global_step)
            self.checkpoint.save(
                epoch=epoch,
                model_state=self.model.state_dict(),
                optimizer_state=self.optimizer.state_dict(),
                metadata={"val_loss": val_loss, "tansenVersion": "1.0.0"},
            )
            if val_loss < best:
                best = val_loss
                torch.save(
                    {
                        "model_state": self.model.state_dict(),
                        "metadata": {"val_loss": val_loss, "tansenVersion": "1.0.0"},
                    },
                    self.checkpoint.directory / "best_validation_loss.pt",
                )
            if self.config.max_steps and self.state.global_step >= self.config.max_steps:
                break
        if self._history_file:
            self._history_file.close()
        return {"best": best, "global_step": self.state.global_step, "history": self.history}


__all__ = ["TansenTrainer", "TansenTrainerConfig"]
