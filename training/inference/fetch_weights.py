"""Fetch frozen Tansen weights into the ephemeral container filesystem. Never log URLs or keys."""

from __future__ import annotations

import os
import urllib.request
from pathlib import Path

MAX_DOWNLOAD_BYTES = 120 * 1024 * 1024


def _auth_header() -> tuple[str, str] | None:
    raw = (os.environ.get("TANSEN_CKPT_URL_AUTH") or "").strip()
    if not raw:
        return None
    name, sep, value = raw.partition(":")
    if not sep:
        raise RuntimeError("TANSEN_CKPT_URL_AUTH must be 'Header-Name: value'.")
    return name.strip(), value.strip()


def download_file(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, method="GET")
    auth = _auth_header()
    if auth:
        req.add_header(auth[0], auth[1])
    tmp = dest.with_suffix(dest.suffix + ".partial")
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            length = resp.headers.get("Content-Length")
            if length is not None and int(length) > MAX_DOWNLOAD_BYTES:
                raise RuntimeError("Checkpoint download exceeds size cap.")
            written = 0
            with tmp.open("wb") as out:
                while True:
                    chunk = resp.read(1024 * 1024)
                    if not chunk:
                        break
                    written += len(chunk)
                    if written > MAX_DOWNLOAD_BYTES:
                        raise RuntimeError("Checkpoint download exceeds size cap.")
                    out.write(chunk)
        tmp.replace(dest)
    finally:
        if tmp.exists():
            tmp.unlink(missing_ok=True)


def materialize_remote_weights(ckpt: Path) -> None:
    """If TANSEN_CKPT_URL is set, download weights (and optional meta) when missing."""
    ckpt_url = (os.environ.get("TANSEN_CKPT_URL") or "").strip()
    if not ckpt_url:
        return
    if not ckpt.is_file():
        print("tansen fetching checkpoint (url redacted)", flush=True)
        download_file(ckpt_url, ckpt)
    meta_url = (os.environ.get("TANSEN_META_URL") or "").strip()
    meta_path = ckpt.parent / "tansen_meta.json"
    if meta_url and not meta_path.is_file():
        print("tansen fetching metadata (url redacted)", flush=True)
        download_file(meta_url, meta_path)
