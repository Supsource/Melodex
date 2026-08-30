"""Quality / default-generator gates for Tansen v1.

create_song must stay fail-closed on the rule composer until:
- legal hold is lifted
- a TES-1 checkpoint with matching meta exists
- validation healthy-rate target is met (measured later)
"""

from __future__ import annotations

from datasets.license_policy import legal_hold_active, tansen_default_generator_allowed

LATENCY_TARGET_CPU_16BAR_S = 8.0
LATENCY_TARGET_MPS_16BAR_S = 3.0
VALIDATION_HEALTHY_THRESHOLD = 70  # existing validateGeneratedProject


def default_create_song_uses_tansen() -> bool:
    """False until legal + packaged checkpoint review."""
    return tansen_default_generator_allowed() and not legal_hold_active()


__all__ = [
    "LATENCY_TARGET_CPU_16BAR_S",
    "LATENCY_TARGET_MPS_16BAR_S",
    "VALIDATION_HEALTHY_THRESHOLD",
    "default_create_song_uses_tansen",
]
