"""Load Tansen v1 or PFM v0 for the Electron sidecar."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from omegaconf import OmegaConf


def looks_like_tansen_state(state: dict[str, Any]) -> bool:
    keys = set(state.keys()) if isinstance(state, dict) else set()
    return any(k.startswith("field_heads.") for k in keys) and (
        any(k.startswith("genre_embed") for k in keys)
        or any(k.startswith("field_embeds.6") for k in keys)
    )


def load_sidecar_model(
    ckpt_path: Path,
    *,
    vocab_size: int,
    device: str,
    force_pfm_v0: bool = False,
) -> tuple[Any, dict[str, Any]]:
    import torch

    tansen_meta: dict[str, Any] = {}
    for candidate in (ckpt_path.parent / "tansen_meta.json", ckpt_path.parent.parent / "tansen_meta.json"):
        if candidate.is_file():
            try:
                tansen_meta = json.loads(candidate.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                tansen_meta = {}
            break

    if ckpt_path.suffix == ".safetensors":
        from safetensors.torch import load_file

        state = load_file(str(ckpt_path))
        payload: dict[str, Any] = {"model_state": state, "metadata": tansen_meta}
    else:
        payload = torch.load(str(ckpt_path), map_location="cpu", weights_only=False)
        if not isinstance(payload, dict):
            raise RuntimeError(f"Invalid checkpoint payload: {ckpt_path}")
        state = payload.get("model_state", payload)
        if isinstance(payload.get("metadata"), dict):
            tansen_meta = {**tansen_meta, **payload["metadata"]}

    if not isinstance(state, dict):
        raise RuntimeError(f"Invalid checkpoint state: {ckpt_path}")

    tes_ver = str(tansen_meta.get("tesVersion") or "")
    if tes_ver and tes_ver != "1.0.0":
        raise RuntimeError(f"incompatible_version: checkpoint TES {tes_ver} != 1.0.0")

    use_tansen = (not force_pfm_v0) and (
        looks_like_tansen_state(state)
        or str(tansen_meta.get("arch") or "") == "TansenV1"
        or "tansen" in str(ckpt_path).lower()
    )

    info: dict[str, Any] = {
        "checkpointPath": str(ckpt_path),
        "tesVersion": tes_ver or ("1.0.0" if use_tansen else None),
    }

    if use_tansen:
        from models.tansen_v1 import build_tansen_v1

        model_cfg = {
            "d_model": int(tansen_meta.get("d_model") or 384),
            "n_heads": int(tansen_meta.get("n_heads") or 8),
            "n_layers": int(tansen_meta.get("n_layers") or 8),
            "dim_feedforward": int(tansen_meta.get("dim_feedforward") or 1536),
            "dropout": 0.1,
            "max_seq_len": int(tansen_meta.get("max_seq_len") or 1024),
            "control_dim": int(tansen_meta.get("control_dim") or 32),
        }
        if isinstance(tansen_meta.get("model"), dict):
            model_cfg.update(tansen_meta["model"])
        if tansen_meta.get("use_prev_melody_pitch") or "1.1.0-local-pitch" in str(
            tansen_meta.get("tansenVersion") or ""
        ):
            model_cfg["use_prev_melody_pitch"] = True
        if any(str(k).startswith("prev_melody") for k in state):
            model_cfg["use_prev_melody_pitch"] = True
        model = build_tansen_v1({"model": model_cfg})
        incompatible = model.load_state_dict(state, strict=False)
        missing = list(getattr(incompatible, "missing_keys", []) or [])
        if any(k.startswith("field_heads") for k in missing):
            raise RuntimeError(f"Tansen checkpoint missing field heads: {missing[:8]}")
        model.to(device)
        model.eval()
        info["checkpointType"] = "TansenV1"
        info["model"] = model_cfg
        info["tansenVersion"] = str(tansen_meta.get("tansenVersion") or "1.0.0")
        return model, info

    from models.project_foundation import build_project_foundation_model

    model_cfg = {
        "d_model": 256,
        "n_heads": 8,
        "n_layers": 6,
        "dim_feedforward": 1024,
        "dropout": 0.1,
        "max_seq_len": 512,
        "control_dim": 32,
    }
    meta_path = ckpt_path.parent.parent / "project_foundation_meta.json"
    if meta_path.is_file():
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            vocab_size = int(meta.get("vocab_size") or vocab_size)
            if isinstance(meta.get("model"), dict):
                model_cfg.update(meta["model"])
        except Exception:  # noqa: BLE001
            pass
    if isinstance(payload.get("metadata"), dict) and isinstance(payload["metadata"].get("model"), dict):
        model_cfg.update(payload["metadata"]["model"])
        vocab_size = int(payload["metadata"].get("vocab_size") or vocab_size)

    emb = state.get("token_embed.weight")
    if emb is not None and hasattr(emb, "shape"):
        vocab_size = int(emb.shape[0])

    cfg = OmegaConf.create({"model": model_cfg})
    model = build_project_foundation_model(cfg, vocab_size=vocab_size, pad_id=0)
    model.load_state_dict(state, strict=False)
    model.to(device)
    model.eval()
    info["checkpointType"] = "ProjectFoundationModel"
    info["model"] = model_cfg
    return model, info
