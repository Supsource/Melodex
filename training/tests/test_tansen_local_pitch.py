"""Previous-melody-pitch conditioning for Tansen local-pitch prototype."""

from __future__ import annotations

import sys
from pathlib import Path

import torch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from export.tansen_packaging import load_tansen_state, save_tansen_pack
from generation.tes1 import (
    BANNED_SAMPLED_EVENT_TYPES,
    EVENT_NOTE,
    EVENT_REST,
    NUM_FIELDS,
    ROLE_BASS,
    ROLE_CHORDS,
    ROLE_MELODY,
    forced_prefix_from_plan,
    validate_tes1_steps,
)
from models.tansen_v1 import TansenV1, count_parameters, prev_melody_ids


def _step(*, et: int, role: int, pitch: int, pos: int = 0, bar: int = 0) -> list[int]:
    return [et, role, pitch, 80, 1, pos, bar, 0]


def test_prev_melody_no_future_leakage() -> None:
    seq = torch.tensor(
        [
            [
                _step(et=EVENT_NOTE, role=ROLE_MELODY, pitch=60),
                _step(et=EVENT_REST, role=ROLE_MELODY, pitch=0),
                _step(et=EVENT_NOTE, role=ROLE_MELODY, pitch=64),
                _step(et=EVENT_NOTE, role=ROLE_MELODY, pitch=72),
            ]
        ],
        dtype=torch.long,
    )
    prev = prev_melody_ids(seq)
    mutated = seq.clone()
    mutated[:, 3:, 2] = 90
    prev2 = prev_melody_ids(mutated)
    assert torch.equal(prev[:, :3], prev2[:, :3])


def test_first_melody_note_prev_is_self_after_inclusive_scan() -> None:
    seq = torch.tensor(
        [
            [
                _step(et=EVENT_REST, role=ROLE_MELODY, pitch=0),
                _step(et=EVENT_NOTE, role=ROLE_MELODY, pitch=67),
            ]
        ],
        dtype=torch.long,
    )
    prev = prev_melody_ids(seq)
    assert int(prev[0, 0].item()) == 0
    assert int(prev[0, 1].item()) == 68


def test_rest_preserves_melody_pitch() -> None:
    seq = torch.tensor(
        [
            [
                _step(et=EVENT_NOTE, role=ROLE_MELODY, pitch=60),
                _step(et=EVENT_REST, role=ROLE_MELODY, pitch=0),
                _step(et=EVENT_NOTE, role=ROLE_MELODY, pitch=62),
            ]
        ],
        dtype=torch.long,
    )
    prev = prev_melody_ids(seq)
    assert int(prev[0, 0].item()) == 61
    assert int(prev[0, 1].item()) == 61
    assert int(prev[0, 2].item()) == 63


def test_bass_and_chords_do_not_update_melody_state() -> None:
    seq = torch.tensor(
        [
            [
                _step(et=EVENT_NOTE, role=ROLE_MELODY, pitch=60),
                _step(et=EVENT_NOTE, role=ROLE_BASS, pitch=36),
                _step(et=EVENT_NOTE, role=ROLE_CHORDS, pitch=48),
                _step(et=EVENT_NOTE, role=ROLE_MELODY, pitch=64),
            ]
        ],
        dtype=torch.long,
    )
    prev = prev_melody_ids(seq)
    assert int(prev[0, 1].item()) == 61
    assert int(prev[0, 2].item()) == 61
    assert 37 not in prev[0].tolist()
    assert 49 not in prev[0].tolist()


def test_local_pitch_param_count_under_20m() -> None:
    model = TansenV1(use_prev_melody_pitch=True)
    n = count_parameters(model)["total"]
    assert n < 20_000_000
    assert n > 14_912_080


def test_seeded_generate_deterministic_and_tes1_valid() -> None:
    model = TansenV1(
        d_model=64,
        n_heads=4,
        n_layers=2,
        dim_feedforward=128,
        max_seq_len=64,
        use_prev_melody_pitch=True,
    )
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
    torch.manual_seed(0)
    a = model.generate(
        ids, control=ctrl, genre_id=g, mood_id=g, key_id=g, max_new_tokens=8, temperature=1.0
    )
    torch.manual_seed(0)
    b = model.generate(
        ids, control=ctrl, genre_id=g, mood_id=g, key_id=g, max_new_tokens=8, temperature=1.0
    )
    assert torch.equal(a, b)
    ok, err = validate_tes1_steps(a[0].tolist())
    assert ok, err
    sampled = a[0, ids.size(1) :, 0].tolist()
    assert all(int(t) not in BANNED_SAMPLED_EVENT_TYPES for t in sampled)
    assert a.size(-1) == NUM_FIELDS


def test_local_pitch_checkpoint_roundtrip(tmp_path) -> None:
    model = TansenV1(
        d_model=32,
        n_heads=4,
        n_layers=1,
        dim_feedforward=64,
        max_seq_len=32,
        use_prev_melody_pitch=True,
    )
    paths = save_tansen_pack(
        model,
        tmp_path,
        dataset_version="d3.test",
        extra_meta={"use_prev_melody_pitch": True, "tansenVersion": "1.1.0-local-pitch"},
    )
    payload = load_tansen_state(paths["pt"])
    loaded = TansenV1(
        d_model=32,
        n_heads=4,
        n_layers=1,
        dim_feedforward=64,
        max_seq_len=32,
        use_prev_melody_pitch=True,
    )
    loaded.load_state_dict(payload["model_state"], strict=True)
    assert loaded.use_prev_melody_pitch
    assert "1.1.0-local-pitch" in (tmp_path / "tansen_meta.json").read_text()
