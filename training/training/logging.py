"""TensorBoard + optional Weights & Biases logging."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from omegaconf import DictConfig, OmegaConf

logger = logging.getLogger(__name__)


@dataclass
class TrainLogger:
    """Thin logging facade used by scaffold entrypoints."""

    run_dir: Path
    tensorboard: bool = True
    wandb_enabled: bool = False
    wandb_project: str = "melodex-ai"
    wandb_entity: str | None = None
    _tb: Any = field(default=None, init=False, repr=False)
    _wandb: Any = field(default=None, init=False, repr=False)

    def __post_init__(self) -> None:
        self.run_dir = Path(self.run_dir)
        self.run_dir.mkdir(parents=True, exist_ok=True)
        if self.tensorboard:
            try:
                from torch.utils.tensorboard import SummaryWriter

                self._tb = SummaryWriter(log_dir=str(self.run_dir / "tensorboard"))
            except Exception as exc:  # pragma: no cover - optional dep issues
                logger.warning("TensorBoard unavailable: %s", exc)
                self._tb = None
        if self.wandb_enabled:
            try:
                import wandb

                self._wandb = wandb
                wandb.init(
                    project=self.wandb_project,
                    entity=self.wandb_entity,
                    dir=str(self.run_dir),
                    resume="allow",
                )
            except Exception as exc:  # pragma: no cover
                logger.warning("W&B unavailable: %s", exc)
                self._wandb = None

    def log_config(self, cfg: DictConfig | dict[str, Any]) -> None:
        config_path = self.run_dir / "config.yaml"
        if isinstance(cfg, DictConfig):
            OmegaConf.save(cfg, config_path)
            container = OmegaConf.to_container(cfg, resolve=True)
        else:
            config_path.write_text(str(cfg), encoding="utf-8")
            container = cfg
        if self._wandb is not None:
            self._wandb.config.update(container, allow_val_change=True)

    def log_metrics(self, metrics: dict[str, float | int], *, step: int) -> None:
        if self._tb is not None:
            for key, value in metrics.items():
                self._tb.add_scalar(key, float(value), global_step=step)
        if self._wandb is not None:
            self._wandb.log({**metrics, "step": step})

    def log_text(self, tag: str, text: str, *, step: int = 0) -> None:
        if self._tb is not None:
            self._tb.add_text(tag, text, global_step=step)

    def close(self) -> None:
        if self._tb is not None:
            self._tb.flush()
            self._tb.close()
        if self._wandb is not None:
            self._wandb.finish()


def create_logger(cfg: DictConfig, run_dir: str | Path) -> TrainLogger:
    log_cfg = cfg.trainer.logging
    return TrainLogger(
        run_dir=Path(run_dir),
        tensorboard=bool(log_cfg.get("tensorboard", True)),
        wandb_enabled=bool(log_cfg.get("wandb", False)),
        wandb_project=str(log_cfg.get("wandb_project", "melodex-ai")),
        wandb_entity=log_cfg.get("wandb_entity"),
    )
