"""Text2MIDI sidecar: a tiny localhost JSON-over-HTTP server.

Protocol (all JSON, no prose, stdout carries exactly ONE machine-readable line):
  stdout (once, after the model is loaded):  {"ready": true, "device": "mps", "port": 51234}
  stdout on startup failure:                 {"ready": false, "error": "..."}
  GET  /health    -> {"ready": true, "device": "mps"}
  GET  /progress  -> {"active": bool, "done": tokens generated so far, "total": token budget}
  POST /generate  {"caption": str, "maxLen": int, "temperature": float, "seed": int|null}
                  -> {"ok": true, "device": str, "elapsedMs": int, "midi": {...}}
                  or {"ok": false, "error": str}
Everything else (logs, progress bars) goes to stderr.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ENGINE = None


def emit(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # keep stdout clean
        sys.stderr.write("[text2midi] " + (fmt % args) + "\n")

    def _send(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/progress":
            self._send(200, dict(ENGINE.progress))
        elif self.path == "/health":
            self._send(200, {"ready": True, "device": ENGINE.device})
        else:
            self._send(404, {"ok": False, "error": "not found"})

    def do_POST(self):
        if self.path != "/generate":
            return self._send(404, {"ok": False, "error": "not found"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            req = json.loads(self.rfile.read(length) or b"{}")
            caption = str(req.get("caption") or "").strip()
            if not caption:
                return self._send(400, {"ok": False, "error": "caption is required"})
            max_len = max(64, min(int(req.get("maxLen") or 1000), 2000))
            temperature = float(req.get("temperature") or 1.0)
            seed = req.get("seed")
            from midi_adapter import score_to_bytes, score_to_json

            t0 = time.time()
            score = ENGINE.generate(caption, max_len, temperature, int(seed) if seed is not None else None)
            midi = score_to_json(score, score_to_bytes(score))
            self._send(
                200,
                {"ok": True, "device": ENGINE.device, "elapsedMs": int((time.time() - t0) * 1000), "midi": midi},
            )
        except Exception as exc:  # noqa: BLE001 - report to caller as structured error
            traceback.print_exc(file=sys.stderr)
            self._send(500, {"ok": False, "error": f"{type(exc).__name__}: {exc}"})


def main() -> int:
    global ENGINE
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=0)
    args = ap.parse_args()
    try:
        from inference import Text2MidiEngine

        ENGINE = Text2MidiEngine()
    except Exception as exc:  # noqa: BLE001
        traceback.print_exc(file=sys.stderr)
        emit({"ready": False, "error": f"{type(exc).__name__}: {exc}"})
        return 1
    httpd = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    emit({"ready": True, "device": ENGINE.device, "port": httpd.server_address[1]})
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
