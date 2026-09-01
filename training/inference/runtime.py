"""Load Tansen once per process. Never reload weights per request. Never emit fake music."""

from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

from generation.sidecar_load import load_sidecar_model
from inference import SUPPORTED_MODEL_VERSION, SUPPORTED_TES_VERSION
from inference.fetch_weights import materialize_remote_weights

GenerateFn = Callable[..., Any]


def detect_device() -> str:
    override = (os.environ.get("TANSEN_DEVICE") or "").strip().lower()
    if override in {"cpu", "cuda", "mps"}:
        return override
    import torch

    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


@dataclass
class TansenRuntime:
    model: Any
    device: str
    ckpt_path: Path
    model_version: str
    tes_version: str
    load_ms: float
    load_info: dict[str, Any] = field(default_factory=dict)
    generate_fn: GenerateFn | None = None


def resolve_checkpoint_path() -> Path:
    env = (os.environ.get("TANSEN_CKPT") or os.environ.get("MELODEX_TANSEN_CHECKPOINT") or "").strip()
    if env:
        return Path(env).expanduser().resolve()
    if (os.environ.get("TANSEN_CKPT_URL") or "").strip():
        return Path("/tmp/tansen/tansen-1.0.0.safetensors")
    here = Path(__file__).resolve().parents[1]
    candidate = here / "outputs" / "tansen" / "exp_real_v2_local_pitch" / "tansen-1.0.0.safetensors"
    if candidate.is_file():
        return candidate
    pt = candidate.with_suffix(".pt")
    if pt.is_file():
        return pt
    raise FileNotFoundError(
        "Tansen v2 checkpoint not found. Set TANSEN_CKPT to tansen-1.0.0.safetensors "
        "(packaged serving weights) or the matching .pt file."
    )


def load_runtime(*, generate_fn: GenerateFn | None = None) -> TansenRuntime:
    ckpt = resolve_checkpoint_path()
    materialize_remote_weights(ckpt)
    if not ckpt.is_file():
        raise FileNotFoundError(
            "Tansen v2 checkpoint not found after optional URL fetch. "
            "Set TANSEN_CKPT to a local safetensors path, or set TANSEN_CKPT_URL."
        )
    device = detect_device()
    t0 = time.perf_counter()
    model, info = load_sidecar_model(ckpt, vocab_size=15000, device=device)
    load_ms = (time.perf_counter() - t0) * 1000.0
    if str(info.get("checkpointType") or "") != "TansenV1":
        raise RuntimeError(
            f"Refusing to serve checkpointType={info.get('checkpointType')!r}. "
            "This process loads frozen Tansen v2 only."
        )
    model_version = str(info.get("tansenVersion") or "")
    tes_version = str(info.get("tesVersion") or SUPPORTED_TES_VERSION)
    if model_version != SUPPORTED_MODEL_VERSION:
        raise RuntimeError(
            f"Loaded checkpoint tansenVersion={model_version!r} is not the frozen serving "
            f"baseline {SUPPORTED_MODEL_VERSION!r}. Refusing to start."
        )
    if tes_version != SUPPORTED_TES_VERSION:
        raise RuntimeError(
            f"Loaded checkpoint tesVersion={tes_version!r} is not {SUPPORTED_TES_VERSION!r}. "
            "Refusing to start."
        )
    model.eval()
    return TansenRuntime(
        model=model,
        device=device,
        ckpt_path=ckpt,
        model_version=model_version,
        tes_version=tes_version,
        load_ms=load_ms,
        load_info=info,
        generate_fn=generate_fn,
    )
