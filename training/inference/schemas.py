"""Request/response helpers for Tansen HTTP inference. No audio, no hidden states."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class GenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    productionPlan: dict[str, Any]
    modelVersion: str | None = None
    tesVersion: str | None = None
    seed: int | None = None
    temperature: float = Field(default=1.0, ge=0.05, le=2.0)
    requestId: str | None = None


def error_payload(
    code: str,
    message: str,
    *,
    generation_status: str = "error",
    request_id: str | None = None,
    generation_id: str | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "ok": False,
        "error": code,
        "message": message,
        "generationStatus": generation_status,
        "document": None,
    }
    if request_id:
        body["requestId"] = request_id
    if generation_id:
        body["generationId"] = generation_id
    if extra:
        body.update(extra)
    return body
