"""Tansen HTTP inference (load-once FastAPI). Weights are never trained here."""

from __future__ import annotations

SUPPORTED_MODEL_VERSION = "1.1.0-local-pitch"
SUPPORTED_TES_VERSION = "1.0.0"
DEFAULT_GENERATE_TIMEOUT_S = 45.0
MAX_BODY_BYTES = 256 * 1024
MAX_INFLIGHT = 1
