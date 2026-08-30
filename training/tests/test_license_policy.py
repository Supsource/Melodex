"""License gate tests."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from datasets.license_policy import (
    assert_corpus_allowed,
    legal_hold_active,
    source_blocked_for_commercial,
    tansen_default_generator_allowed,
)
from tansen_gates import default_create_song_uses_tansen


def test_pop909_blocked() -> None:
    assert source_blocked_for_commercial("dataset.pop909")
    with pytest.raises(PermissionError):
        assert_corpus_allowed("pop909")


def test_slakh_and_maestro_blocked() -> None:
    assert source_blocked_for_commercial("slakh2100")
    assert source_blocked_for_commercial("dataset.maestro")
    with pytest.raises(PermissionError):
        assert_corpus_allowed("maestro")


def test_synthetic_allowed() -> None:
    assert_corpus_allowed("first_party.synthetic")
    assert not source_blocked_for_commercial("melodex.synthetic")


def test_legal_hold_blocks_default_generator() -> None:
    assert legal_hold_active()
    assert tansen_default_generator_allowed() is False
    assert default_create_song_uses_tansen() is False
