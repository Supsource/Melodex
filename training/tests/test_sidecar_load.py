"""Sidecar loader: Tansen vs PFM v0 ablation."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from export.tansen_packaging import save_tansen_pack
from generation.sidecar_load import load_sidecar_model, looks_like_tansen_state
from models.tansen_v1 import TansenV1


def test_looks_like_tansen_state() -> None:
    model = TansenV1(d_model=32, n_heads=4, n_layers=1, dim_feedforward=64, max_seq_len=16)
    state = model.state_dict()
    assert looks_like_tansen_state(state)
    assert not looks_like_tansen_state({"token_embed.weight": 1, "control_proj.weight": 1})


def test_load_tansen_pack(tmp_path: Path) -> None:
    model = TansenV1(d_model=32, n_heads=4, n_layers=1, dim_feedforward=64, max_seq_len=32)
    save_tansen_pack(model, tmp_path, extra_meta={"model": {
        "d_model": 32,
        "n_heads": 4,
        "n_layers": 1,
        "dim_feedforward": 64,
        "max_seq_len": 32,
        "control_dim": 32,
    }})
    loaded, info = load_sidecar_model(tmp_path / "tansen-1.0.0.pt", vocab_size=15000, device="cpu")
    assert info["checkpointType"] == "TansenV1"
    assert type(loaded).__name__ == "TansenV1"


def test_force_pfm_v0_on_tansen_weights_still_detects_heads(tmp_path: Path) -> None:
    """Ablation flag is honored by generate.py; loader force_pfm_v0 tries PFM architecture."""
    model = TansenV1(d_model=32, n_heads=4, n_layers=1, dim_feedforward=64, max_seq_len=32)
    save_tansen_pack(model, tmp_path, extra_meta={"model": {
        "d_model": 32,
        "n_heads": 4,
        "n_layers": 1,
        "dim_feedforward": 64,
        "max_seq_len": 32,
        "control_dim": 32,
    }})
    loaded, info = load_sidecar_model(
        tmp_path / "tansen-1.0.0.pt",
        vocab_size=15000,
        device="cpu",
        force_pfm_v0=True,
    )
    assert info["checkpointType"] == "ProjectFoundationModel"
    assert type(loaded).__name__ == "ProjectFoundationModel"
