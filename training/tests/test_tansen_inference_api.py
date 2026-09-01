from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Any

import pytest

os.environ.setdefault("TANSEN_API_KEY", "test-key")
os.environ.setdefault("TANSEN_SKIP_MODEL_LOAD", "1")
os.environ.setdefault("TANSEN_DEVICE", "cpu")

from fastapi.testclient import TestClient

from inference.app import app, override_api_key, override_runtime
from inference.runtime import TansenRuntime, load_runtime, resolve_checkpoint_path
from inference.schemas import GenerateRequest


STUB_DOC = {
    "id": "doc.test",
    "tracks": [{"id": "t1", "name": "Lead"}],
    "clips": [],
    "timeline": {"ppq": 480, "lengthTicks": 1920},
}

MIN_PLAN = {
    "schemaVersion": "1.0.0",
    "genre": "lofi",
    "mood": "chill",
    "tempoBpm": 85,
    "key": "A minor",
    "bars": 8,
    "structure": [{"section": "verse", "bars": 8}],
    "harmony": {"progression": ["Am"], "rhythmPattern": "pad"},
    "prompt": "test",
}


def _stub_runtime(**kwargs: Any) -> TansenRuntime:
    def _gen(*_a: Any, **_k: Any) -> dict[str, Any]:
        return STUB_DOC

    return TansenRuntime(
        model=object(),
        device="cpu",
        ckpt_path=Path("/tmp/tansen-1.0.0.safetensors"),
        model_version="1.1.0-local-pitch",
        tes_version="1.0.0",
        load_ms=12.0,
        load_info={"checkpointType": "TansenV1", "tansenVersion": "1.1.0-local-pitch"},
        generate_fn=kwargs.get("generate_fn", _gen),
    )


@pytest.fixture
def client() -> TestClient:
    override_api_key("test-key")
    override_runtime(_stub_runtime())
    with TestClient(app) as c:
        override_api_key("test-key")
        override_runtime(_stub_runtime())
        yield c
        override_runtime(None)


def _auth(extra: dict[str, str] | None = None) -> dict[str, str]:
    headers = {"x-api-key": "test-key"}
    if extra:
        headers.update(extra)
    return headers


def test_health_without_ready_model() -> None:
    override_runtime(None)
    with TestClient(app) as c:
        r = c.get("/health")
        assert r.status_code == 200
        assert r.json()["ok"] is True


def test_ready_503_when_unloaded() -> None:
    override_runtime(None)
    with TestClient(app) as c:
        r = c.get("/ready")
        assert r.status_code == 503
        assert r.json()["error"] == "not_ready"


def test_ready_ok(client: TestClient) -> None:
    r = client.get("/ready")
    assert r.status_code == 200
    body = r.json()
    assert body["ready"] is True
    assert body["modelVersion"] == "1.1.0-local-pitch"
    assert body["tesVersion"] == "1.0.0"
    assert body["device"] == "cpu"
    assert "checkpoint" not in body
    assert "checkpointPath" not in body


def test_generate_success(client: TestClient) -> None:
    r = client.post(
        "/v1/generate",
        headers=_auth(),
        json={"productionPlan": MIN_PLAN, "modelVersion": "1.1.0-local-pitch", "seed": 1},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["generationStatus"] == "success"
    assert body["modelVersion"] == "1.1.0-local-pitch"
    assert body["tesVersion"] == "1.0.0"
    assert body["generationId"]
    assert body["requestId"]
    assert body["document"]["id"] == "doc.test"
    assert body["metrics"]["usedCheckpoint"] is True
    assert "checkpointPath" not in (body.get("metrics") or {})
    assert "checkpointPath" not in (body.get("diagnostics") or {})
    assert "checkpoint" not in body
    assert "hidden" not in body
    assert "state_dict" not in body
    assert "weights" not in body


def test_unsupported_model(client: TestClient) -> None:
    r = client.post(
        "/v1/generate",
        headers=_auth(),
        json={"productionPlan": MIN_PLAN, "modelVersion": "9.9.9"},
    )
    assert r.status_code == 400
    body = r.json()
    assert body["ok"] is False
    assert body["error"] == "unsupported_model"
    assert body["document"] is None


def test_malformed_request(client: TestClient) -> None:
    r = client.post("/v1/generate", headers=_auth(), json={"notAPlan": True})
    assert r.status_code == 422
    body = r.json()
    assert body["ok"] is False
    assert body["error"] == "validation_error"
    assert body["document"] is None


def test_auth_failure(client: TestClient) -> None:
    r = client.post("/v1/generate", json={"productionPlan": MIN_PLAN})
    assert r.status_code == 401
    r2 = client.post(
        "/v1/generate",
        headers={"x-api-key": "wrong"},
        json={"productionPlan": MIN_PLAN},
    )
    assert r2.status_code == 401
    assert r2.json()["document"] is None


def test_generate_error_never_fakes_music(client: TestClient) -> None:
    def boom(*_a: Any, **_k: Any) -> dict[str, Any]:
        raise RuntimeError("cuda exploded")

    override_runtime(_stub_runtime(generate_fn=boom))
    r = client.post("/v1/generate", headers=_auth(), json={"productionPlan": MIN_PLAN})
    assert r.status_code == 500
    body = r.json()
    assert body["ok"] is False
    assert body["document"] is None
    assert body["generationStatus"] == "error"


def test_timeout_mapping(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def slow(*_a: Any, **_k: Any) -> dict[str, Any]:
        time.sleep(0.4)
        return STUB_DOC

    monkeypatch.setenv("TANSEN_GENERATE_TIMEOUT_S", "0.05")
    override_runtime(_stub_runtime(generate_fn=slow))
    r = client.post("/v1/generate", headers=_auth(), json={"productionPlan": MIN_PLAN})
    assert r.status_code == 504
    body = r.json()
    assert body["error"] == "timeout"
    assert body["document"] is None


def test_pydantic_rejects_extra_fields() -> None:
    with pytest.raises(Exception):
        GenerateRequest.model_validate({"productionPlan": MIN_PLAN, "weights": [1]})


def test_load_runtime_rejects_wrong_version(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    ckpt = tmp_path / "tansen-1.0.0.safetensors"
    ckpt.write_bytes(b"x")
    monkeypatch.setenv("TANSEN_CKPT", str(ckpt))

    def fake_load(_path: Path, **_kwargs: Any) -> tuple[object, dict[str, Any]]:
        return object(), {
            "checkpointType": "TansenV1",
            "tansenVersion": "1.0.0",
            "tesVersion": "1.0.0",
        }

    monkeypatch.setattr("inference.runtime.load_sidecar_model", fake_load)
    with pytest.raises(RuntimeError, match="1.1.0-local-pitch"):
        load_runtime()


def test_resolve_checkpoint_uses_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    p = tmp_path / "tansen-1.0.0.safetensors"
    p.write_bytes(b"x")
    monkeypatch.setenv("TANSEN_CKPT", str(p))
    assert resolve_checkpoint_path() == p.resolve()
