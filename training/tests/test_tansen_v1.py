"""Tansen v1 model smoke tests."""

from __future__ import annotations

import sys
from pathlib import Path

import torch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from export.tansen_packaging import save_tansen_pack
from generation.tes1 import BANNED_SAMPLED_EVENT_TYPES, NUM_FIELDS, forced_prefix_from_plan
from models.tansen_v1 import TansenV1, build_tansen_v1, count_parameters


def test_tiny_forward_and_generate() -> None:
    model = TansenV1(
        d_model=64,
        n_heads=4,
        n_layers=2,
        dim_feedforward=128,
        max_seq_len=64,
    )
    counts = count_parameters(model)
    assert counts["total"] > 10_000
    assert counts["total"] < 30_000_000
    plan = {
        "bars": 4,
        "genre": "lofi",
        "mood": "chill",
        "tempoBpm": 90,
        "key": "A minor",
        "structure": [{"section": "verse", "bars": 4}],
        "harmony": {"progression": ["Am", "F"]},
        "tracks": [{"type": "melody"}],
    }
    prefix = forced_prefix_from_plan(plan)
    ids = torch.tensor([prefix], dtype=torch.long)
    ctrl = torch.zeros(1, 32)
    g = torch.zeros(1, dtype=torch.long)
    out = model(ids, torch.ones(1, ids.size(1)), control=ctrl, genre_id=g, mood_id=g, key_id=g)
    assert len(out["logits"]) == NUM_FIELDS
    gen = model.generate(ids, control=ctrl, genre_id=g, mood_id=g, key_id=g, max_new_tokens=4, temperature=0)
    assert gen.size(-1) == NUM_FIELDS
    assert gen.size(1) > ids.size(1)
    sampled_types = gen[0, ids.size(1) :, 0].tolist()
    assert all(int(t) not in BANNED_SAMPLED_EVENT_TYPES for t in sampled_types)
    gen_pt = model.generate(
        ids,
        control=ctrl,
        genre_id=g,
        mood_id=g,
        key_id=g,
        max_new_tokens=4,
        temperature=1.0,
        pitch_temperature=0.5,
    )
    assert gen_pt.size(-1) == NUM_FIELDS
    assert gen_pt.size(1) > ids.size(1)
    sampled_pt = gen_pt[0, ids.size(1) :, 0].tolist()
    assert all(int(t) not in BANNED_SAMPLED_EVENT_TYPES for t in sampled_pt)


def test_baseline_parameter_count_in_spec_range() -> None:
    model = build_tansen_v1()
    total = count_parameters(model)["total"]
    assert 10_000_000 <= total <= 30_000_000


def test_packaging_writes_meta(tmp_path) -> None:
    model = TansenV1(d_model=32, n_heads=4, n_layers=1, dim_feedforward=64, max_seq_len=32)
    paths = save_tansen_pack(model, tmp_path, dataset_version="d1.test")
    meta = (tmp_path / "tansen_meta.json").read_text(encoding="utf-8")
    assert "1.0.0" in meta
    assert "TansenV1" in meta
    assert Path(paths["pt"]).is_file()
