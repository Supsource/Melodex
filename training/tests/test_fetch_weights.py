from __future__ import annotations

import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

from inference.fetch_weights import download_file, materialize_remote_weights


@pytest.fixture
def http_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[str, Path]:
    src = tmp_path / "src"
    src.mkdir()
    (src / "tansen-1.0.0.safetensors").write_bytes(b"fake-weights")
    (src / "tansen_meta.json").write_text('{"tansenVersion":"1.1.0-local-pitch"}', encoding="utf-8")

    handler_cls = SimpleHTTPRequestHandler

    class _Handler(handler_cls):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(src), **kwargs)

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    port = httpd.server_address[1]
    yield f"http://127.0.0.1:{port}", src
    httpd.shutdown()
    monkeypatch.delenv("TANSEN_CKPT_URL", raising=False)
    monkeypatch.delenv("TANSEN_META_URL", raising=False)


def test_download_file(http_dir: tuple[str, Path], tmp_path: Path) -> None:
    base, _ = http_dir
    dest = tmp_path / "out" / "tansen-1.0.0.safetensors"
    download_file(f"{base}/tansen-1.0.0.safetensors", dest)
    assert dest.read_bytes() == b"fake-weights"


def test_bearer_auth_required(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    src = tmp_path / "src"
    src.mkdir()
    (src / "tansen-1.0.0.safetensors").write_bytes(b"fake-weights")

    class _AuthHandler(SimpleHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            auth = self.headers.get("Authorization") or ""
            if auth != "Bearer test-token":
                self.send_error(401, "unauthorized")
                return
            super().do_GET()

        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(src), **kwargs)

        def log_message(self, _fmt: str, *_args: object) -> None:
            return

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), _AuthHandler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        base = f"http://127.0.0.1:{httpd.server_address[1]}"
        dest = tmp_path / "out" / "tansen-1.0.0.safetensors"
        monkeypatch.delenv("TANSEN_CKPT_URL_AUTH", raising=False)
        with pytest.raises(Exception):
            download_file(f"{base}/tansen-1.0.0.safetensors", dest)
        monkeypatch.setenv("TANSEN_CKPT_URL_AUTH", "Authorization: Bearer test-token")
        download_file(f"{base}/tansen-1.0.0.safetensors", dest)
        assert dest.read_bytes() == b"fake-weights"
    finally:
        httpd.shutdown()
        monkeypatch.delenv("TANSEN_CKPT_URL_AUTH", raising=False)


def test_materialize_remote_weights(
    http_dir: tuple[str, Path], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    base, _ = http_dir
    dest = tmp_path / "cache" / "tansen-1.0.0.safetensors"
    monkeypatch.setenv("TANSEN_CKPT_URL", f"{base}/tansen-1.0.0.safetensors")
    monkeypatch.setenv("TANSEN_META_URL", f"{base}/tansen_meta.json")
    materialize_remote_weights(dest)
    assert dest.read_bytes() == b"fake-weights"
    assert (dest.parent / "tansen_meta.json").is_file()
    materialize_remote_weights(dest)

