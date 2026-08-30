"""Tansen dataset license gate.

POP909, Slakh2100, and MAESTRO are blocked for commercial Tansen training until
legal sign-off. First-party synthetic Melodex data is allowed.

Override (research machines only, not a commercial clearance):
  MELODEX_DATASET_LEGAL_OVERRIDE=1
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

POLICY_VERSION = "1.0.0"

# SPDX / status: unverified for commercial derivative-model use.
COMMERCIAL_BLOCKED_SOURCES = frozenset(
    {
        "pop909",
        "dataset.pop909",
        "dataset.pop909.v1",
        "slakh",
        "slakh2100",
        "dataset.slakh2100",
        "maestro",
        "dataset.maestro",
        "dataset.maestro.v3",
    }
)

ALLOWED_SOURCES = frozenset(
    {
        "first_party.synthetic",
        "melodex.synthetic",
        "model.project_foundation_v1",
        "generated",
    }
)

_ROOT = Path(__file__).resolve().parents[1]
ALLOWLIST_PATH = _ROOT / "datasets" / "allowed_corpus.json"


def legal_override_enabled() -> bool:
    return os.environ.get("MELODEX_DATASET_LEGAL_OVERRIDE", "").strip() in {
        "1",
        "true",
        "TRUE",
        "yes",
    }


def load_allowlist() -> dict[str, Any]:
    if not ALLOWLIST_PATH.is_file():
        return {
            "policyVersion": POLICY_VERSION,
            "commercialCleared": False,
            "allowedSources": sorted(ALLOWED_SOURCES),
            "blockedUntilVerified": sorted(COMMERCIAL_BLOCKED_SOURCES),
        }
    return json.loads(ALLOWLIST_PATH.read_text(encoding="utf-8"))


def commercial_training_cleared() -> bool:
    data = load_allowlist()
    return bool(data.get("commercialCleared")) is True and not legal_hold_active()


def legal_hold_active() -> bool:
    """True until counsel flips commercialCleared in allowed_corpus.json."""
    data = load_allowlist()
    return not bool(data.get("commercialCleared"))


def normalize_source(source: str | None) -> str:
    return str(source or "").strip().lower()


def source_blocked_for_commercial(source: str | None) -> bool:
    s = normalize_source(source)
    if not s:
        return True
    if s in ALLOWED_SOURCES or any(s.startswith(a) for a in ALLOWED_SOURCES):
        return False
    if any(token in s for token in COMMERCIAL_BLOCKED_SOURCES):
        return True
    # Unknown source: do not use until verified.
    return True


def assert_corpus_allowed(source: str | None, *, purpose: str = "tansen_train") -> None:
    if legal_override_enabled():
        return
    if purpose.startswith("tansen") and source_blocked_for_commercial(source):
        raise PermissionError(
            f"Dataset source {source!r} is not cleared for commercial Tansen training. "
            "Use first-party synthetic data or obtain legal sign-off and set "
            "commercialCleared=true in training/datasets/allowed_corpus.json. "
            "Research-only override: MELODEX_DATASET_LEGAL_OVERRIDE=1."
        )


def tansen_default_generator_allowed() -> bool:
    """Product default create_song must not use uncleared weights."""
    return commercial_training_cleared()


__all__ = [
    "ALLOWED_SOURCES",
    "COMMERCIAL_BLOCKED_SOURCES",
    "POLICY_VERSION",
    "assert_corpus_allowed",
    "commercial_training_cleared",
    "legal_hold_active",
    "legal_override_enabled",
    "load_allowlist",
    "source_blocked_for_commercial",
    "tansen_default_generator_allowed",
]
