#!/usr/bin/env python3
"""Run the Tansen inference server (CPU by default). Does not train or reload per request."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

_TRAINING_ROOT = Path(__file__).resolve().parents[1]
if str(_TRAINING_ROOT) not in sys.path:
    sys.path.insert(0, str(_TRAINING_ROOT))


def main() -> None:
    default_port = int((os.environ.get("PORT") or os.environ.get("TANSEN_PORT") or "8000").strip())
    parser = argparse.ArgumentParser(description="Serve frozen Tansen v2 over HTTP.")
    parser.add_argument("--host", default=os.environ.get("TANSEN_HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=default_port)
    parser.add_argument(
        "--ckpt",
        default=os.environ.get("TANSEN_CKPT", ""),
        help="Path to tansen-1.0.0.safetensors (preferred) or .pt",
    )
    parser.add_argument("--device", default=os.environ.get("TANSEN_DEVICE", "cpu"))
    args = parser.parse_args()
    if args.ckpt:
        os.environ["TANSEN_CKPT"] = args.ckpt
    os.environ["TANSEN_DEVICE"] = args.device
    os.environ.setdefault("TANSEN_API_KEY", os.environ.get("MELODEX_TANSEN_API_KEY", ""))

    import logging

    import uvicorn

    class _DropSecretsFilter(logging.Filter):
        def filter(self, record: logging.LogRecord) -> bool:
            msg = record.getMessage()
            lowered = msg.lower()
            if "x-api-key" in lowered or "authorization" in lowered:
                return False
            if "tansen_api_key" in lowered or "melodex_tansen_api_key" in lowered:
                return False
            return True

    logging.getLogger("uvicorn.access").addFilter(_DropSecretsFilter())

    uvicorn.run(
        "inference.app:app",
        host=args.host,
        port=args.port,
        workers=1,
        log_level="info",
        access_log=True,
        use_colors=False,
    )


if __name__ == "__main__":
    main()
