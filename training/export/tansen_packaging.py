"""Tansen checkpoint packaging: safetensors + tansen_meta.json."""

from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import torch

from generation.tes1 import FIELD_VOCAB_SIZES, TANSEN_VERSION, TES_VERSION
from models.tansen_v1 import TansenV1, count_parameters


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _git_commit() -> str | None:
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "HEAD"],
            cwd=Path(__file__).resolve().parents[2],
            stderr=subprocess.DEVNULL,
            text=True,
        )
        return out.strip()
    except Exception:  # noqa: BLE001
        return None


def build_tansen_meta(
    model: TansenV1,
    *,
    dataset_version: str = "d1.0.0",
    corpus_hash: str | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    params = count_parameters(model)
    meta: dict[str, Any] = {
        "tansenVersion": getattr(model, "tansen_version", TANSEN_VERSION),
        "tesVersion": TES_VERSION,
        "arch": "TansenV1",
        "fieldVocabSizes": FIELD_VOCAB_SIZES,
        "d_model": model.d_model,
        "n_layers": int(getattr(model.encoder, "num_layers", 8)),
        "max_seq_len": model.max_seq_len,
        "control_dim": model.control_dim,
        "parameterCount": params,
        "datasetVersion": dataset_version,
        "corpusHash": corpus_hash,
        "gitCommit": _git_commit(),
        "torchVersion": torch.__version__,
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "incompatibleWith": ["project_foundation_v0", "harmony_transformer_v0", "pfm_v2_5field"],
    }
    if extra:
        meta.update(extra)
    return meta


def save_tansen_pack(
    model: TansenV1,
    dest_dir: str | Path,
    *,
    dataset_version: str = "d1.0.0",
    corpus_hash: str | None = None,
    extra_meta: dict[str, Any] | None = None,
) -> dict[str, str]:
    dest = Path(dest_dir)
    dest.mkdir(parents=True, exist_ok=True)
    pt_path = dest / "tansen-1.0.0.pt"
    payload = {
        "model_state": model.state_dict(),
        "metadata": build_tansen_meta(
            model,
            dataset_version=dataset_version,
            corpus_hash=corpus_hash,
            extra=extra_meta,
        ),
    }
    torch.save(payload, pt_path)
    st_path = dest / "tansen-1.0.0.safetensors"
    try:
        from safetensors.torch import save_file

        save_file({k: v.contiguous() for k, v in model.state_dict().items()}, str(st_path))
    except ImportError:
        st_path.write_text("safetensors not installed; use tansen-1.0.0.pt\n", encoding="utf-8")

    meta = payload["metadata"]
    if st_path.is_file() and st_path.suffix == ".safetensors" and st_path.stat().st_size > 100:
        meta["checksumSha256"] = _sha256(st_path)
        meta["weightsFile"] = st_path.name
    else:
        meta["checksumSha256"] = _sha256(pt_path)
        meta["weightsFile"] = pt_path.name
    meta_path = dest / "tansen_meta.json"
    meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    return {"pt": str(pt_path), "meta": str(meta_path), "safetensors": str(st_path)}


def load_tansen_state(path: str | Path) -> dict[str, Any]:
    p = Path(path)
    if p.suffix == ".safetensors":
        from safetensors.torch import load_file

        return {"model_state": load_file(str(p)), "metadata": {}}
    payload = torch.load(p, map_location="cpu", weights_only=False)
    if isinstance(payload, dict) and "model_state" in payload:
        return payload
    return {"model_state": payload, "metadata": {}}


def assert_tansen_compatible(meta: dict[str, Any] | None) -> None:
    if not meta:
        return
    tes = str(meta.get("tesVersion") or meta.get("tes_version") or "")
    if tes and tes != TES_VERSION:
        raise RuntimeError(
            f"Incompatible TES version {tes} (expected {TES_VERSION}). Refusing to load."
        )
    arch = str(meta.get("arch") or meta.get("tansenVersion") or "")
    if meta.get("incompatibleWith") and "TansenV1" not in str(meta.get("arch")):
        if "project_foundation" in str(meta).lower() and "tansen" not in str(meta).lower():
            raise RuntimeError("Checkpoint is not Tansen v1 (TES-1).")
    del arch


__all__ = [
    "assert_tansen_compatible",
    "build_tansen_meta",
    "load_tansen_state",
    "save_tansen_pack",
]
