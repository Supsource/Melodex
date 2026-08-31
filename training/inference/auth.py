"""API-key authentication for the Tansen inference server."""

from __future__ import annotations

import hmac
import os

from fastapi import HTTPException, Request, status

from inference.schemas import error_payload


def configured_api_key() -> str:
    key = (os.environ.get("TANSEN_API_KEY") or os.environ.get("MELODEX_TANSEN_API_KEY") or "").strip()
    if not key:
        raise RuntimeError(
            "TANSEN_API_KEY (or MELODEX_TANSEN_API_KEY) must be set before serving. "
            "Refuse to start an unauthenticated inference process."
        )
    return key


def require_api_key(request: Request, expected: str) -> None:
    provided = (request.headers.get("x-api-key") or "").strip()
    if not provided:
        auth = request.headers.get("authorization") or ""
        if auth.lower().startswith("bearer "):
            provided = auth[7:].strip()
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=error_payload(
                "auth_failed",
                "Invalid or missing API key.",
                generation_status="error",
            ),
        )
