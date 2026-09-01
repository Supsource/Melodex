"""FastAPI Tansen inference: load once, generate CorpusDocument, never fake music."""

from __future__ import annotations

import asyncio
import os
import time
import uuid
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from inference import (
    DEFAULT_GENERATE_TIMEOUT_S,
    MAX_BODY_BYTES,
    MAX_INFLIGHT,
    SUPPORTED_MODEL_VERSION,
    SUPPORTED_TES_VERSION,
)
from inference.auth import configured_api_key, require_api_key
from inference.runtime import TansenRuntime, load_runtime
from inference.schemas import GenerateRequest, error_payload
from inference.serve_generate import run_loaded_generate

_runtime: TansenRuntime | None = None
_api_key: str = ""
_inflight = asyncio.Semaphore(int(os.environ.get("TANSEN_MAX_INFLIGHT", str(MAX_INFLIGHT))))


def _generate_timeout_s() -> float:
    return float(os.environ.get("TANSEN_GENERATE_TIMEOUT_S", str(DEFAULT_GENERATE_TIMEOUT_S)))


def _max_body() -> int:
    return int(os.environ.get("TANSEN_MAX_BODY_BYTES", str(MAX_BODY_BYTES)))


class BodySizeLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):  # type: ignore[no-untyped-def]
        content_length = request.headers.get("content-length")
        if content_length is not None:
            try:
                limit = _max_body()
                if int(content_length) > limit:
                    return JSONResponse(
                        status_code=413,
                        content=error_payload(
                            "payload_too_large",
                            f"Request body exceeds {limit} bytes.",
                        ),
                    )
            except ValueError:
                pass
        return await call_next(request)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _runtime, _api_key
    skip = os.environ.get("TANSEN_SKIP_MODEL_LOAD", "").strip().lower() in {"1", "true", "yes"}
    _api_key = configured_api_key()
    if skip:
        _runtime = None
    else:
        _runtime = load_runtime()
        print(
            f"tansen ready modelVersion={_runtime.model_version} "
            f"tesVersion={_runtime.tes_version} device={_runtime.device}",
            flush=True,
        )
    yield
    _runtime = None


app = FastAPI(
    title="Melodex Tansen Inference",
    version=SUPPORTED_MODEL_VERSION,
    lifespan=lifespan,
)
app.add_middleware(BodySizeLimitMiddleware)


def override_runtime(runtime: TansenRuntime | None) -> None:
    """Tests only: inject a stub runtime without loading 15M weights."""
    global _runtime
    _runtime = runtime


def override_api_key(key: str) -> None:
    global _api_key
    _api_key = key


@app.exception_handler(RequestValidationError)
async def validation_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content=error_payload(
            "validation_error",
            "Malformed generate request.",
            extra={"details": exc.errors()},
        ),
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail
    if isinstance(detail, dict):
        return JSONResponse(status_code=exc.status_code, content=detail)
    return JSONResponse(
        status_code=exc.status_code,
        content=error_payload("http_error", str(detail)),
    )


@app.get("/health")
def health() -> dict[str, Any]:
    return {"ok": True, "status": "ok"}


@app.get("/ready")
def ready() -> JSONResponse:
    rt = _runtime
    if rt is None or rt.model is None:
        return JSONResponse(
            status_code=503,
            content={
                "ok": False,
                "ready": False,
                "error": "not_ready",
                "message": "Model is not loaded.",
            },
        )
    return JSONResponse(
        {
            "ok": True,
            "ready": True,
            "modelVersion": rt.model_version,
            "tesVersion": rt.tes_version,
            "device": str(rt.device),
            "loadMs": round(rt.load_ms, 2),
        }
    )


def _unsupported_version_response(
    *,
    field: str,
    got: str,
    expected: str,
    request_id: str,
) -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content=error_payload(
            "unsupported_model",
            f"Unsupported {field}={got!r}; this process serves {expected!r} only.",
            request_id=request_id,
            extra={
                "supportedModelVersion": SUPPORTED_MODEL_VERSION,
                "supportedTesVersion": SUPPORTED_TES_VERSION,
            },
        ),
    )


@app.post("/v1/generate")
async def generate(request: Request, body: GenerateRequest) -> JSONResponse:
    require_api_key(request, _api_key)
    request_id = (body.requestId or str(uuid.uuid4())).strip()
    generation_id = str(uuid.uuid4())

    if body.modelVersion is not None and body.modelVersion != SUPPORTED_MODEL_VERSION:
        return _unsupported_version_response(
            field="modelVersion",
            got=body.modelVersion,
            expected=SUPPORTED_MODEL_VERSION,
            request_id=request_id,
        )
    if body.tesVersion is not None and body.tesVersion != SUPPORTED_TES_VERSION:
        return _unsupported_version_response(
            field="tesVersion",
            got=body.tesVersion,
            expected=SUPPORTED_TES_VERSION,
            request_id=request_id,
        )

    if _runtime is None or _runtime.model is None:
        return JSONResponse(
            status_code=503,
            content=error_payload("not_ready", "Model is not loaded.", request_id=request_id),
        )
    rt = _runtime

    acquired = False
    try:
        await asyncio.wait_for(_inflight.acquire(), timeout=0.05)
        acquired = True
    except TimeoutError:
        return JSONResponse(
            status_code=503,
            content=error_payload(
                "overloaded",
                "Another generation is already in flight on this process.",
                request_id=request_id,
                generation_id=generation_id,
            ),
        )

    t0 = time.perf_counter()
    try:

        timeout_s = _generate_timeout_s()

        def _run() -> dict[str, Any]:
            return run_loaded_generate(
                rt,
                production_plan=body.productionPlan,
                seed=body.seed,
                temperature=body.temperature,
            )

        try:
            payload = await asyncio.wait_for(
                asyncio.to_thread(_run),
                timeout=timeout_s,
            )
        except TimeoutError:
            return JSONResponse(
                status_code=504,
                content=error_payload(
                    "timeout",
                    f"Generation exceeded {timeout_s:.0f}s.",
                    request_id=request_id,
                    generation_id=generation_id,
                    extra={"metrics": {"inferenceMs": int(timeout_s * 1000)}},
                ),
            )
        except Exception as exc:  # noqa: BLE001 — map to error, never fake a document
            return JSONResponse(
                status_code=500,
                content=error_payload(
                    "generate_failed",
                    str(exc) or "Generation failed.",
                    request_id=request_id,
                    generation_id=generation_id,
                ),
            )

        document = payload.get("document") if isinstance(payload, dict) else None
        if not isinstance(document, dict) or "tracks" not in document:
            return JSONResponse(
                status_code=500,
                content=error_payload(
                    "invalid_document",
                    "Generator returned no CorpusDocument. Refusing to invent music.",
                    request_id=request_id,
                    generation_id=generation_id,
                ),
            )

        inference_ms = (time.perf_counter() - t0) * 1000.0
        sidecar_metrics = payload.get("metrics") if isinstance(payload, dict) else {}
        if not isinstance(sidecar_metrics, dict):
            sidecar_metrics = {}
        diagnostics = payload.get("diagnostics") if isinstance(payload, dict) else {}
        public_diagnostics: dict[str, Any] = {}
        if isinstance(diagnostics, dict):
            public_diagnostics = {
                k: v
                for k, v in diagnostics.items()
                if k not in {"checkpointPath", "checkpoint"}
            }
        melody_source = str(public_diagnostics.get("melodySource") or "")
        generation_status = "fallback" if melody_source == "fallback_template" else "success"

        return JSONResponse(
            {
                "ok": True,
                "generationStatus": generation_status,
                "generationId": generation_id,
                "requestId": request_id,
                "modelVersion": rt.model_version,
                "tesVersion": rt.tes_version,
                "document": document,
                "diagnostics": public_diagnostics,
                "metrics": {
                    "inferenceMs": round(inference_ms, 2),
                    "sidecarInferenceMs": sidecar_metrics.get("inferenceMs"),
                    "trackCount": sidecar_metrics.get("trackCount"),
                    "noteCount": sidecar_metrics.get("noteCount"),
                    "clipCount": sidecar_metrics.get("clipCount"),
                    "usedCheckpoint": True,
                    "device": str(rt.device),
                },
            }
        )
    finally:
        if acquired:
            _inflight.release()
