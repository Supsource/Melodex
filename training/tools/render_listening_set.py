#!/usr/bin/env python3
"""Render a small v2 vs v1 vs recipe listening set (MIDI + WAV if fluidsynth exists)."""

from __future__ import annotations

import json
import shutil
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import torch

from generation import generate_project
from generation.assemble import assemble_corpus_document
from generation.production_plan import production_plan_to_request
from generation.sidecar_load import load_sidecar_model
from generation.tansen_control import tansen_control_from_plan

PPQ = 480
SF = REPO / "assets" / "soundfonts" / "MuseScore_General.sf3"


def _vlq(value: int) -> bytes:
    value = max(0, int(value))
    buf = [value & 0x7F]
    value >>= 7
    while value:
        buf.append(0x80 | (value & 0x7F))
        value >>= 7
    return bytes(reversed(buf))


def write_midi(path: Path, notes: list[dict], tempo_bpm: int) -> None:
    us_per_beat = int(60_000_000 / max(1, tempo_bpm))
    events: list[tuple[int, bytes]] = [(0, bytes([0xFF, 0x51, 0x03]) + struct.pack(">I", us_per_beat)[1:])]
    for n in notes:
        start = int(n["start"])
        dur = max(1, int(n["dur"]))
        ch = int(n.get("ch", 0)) & 0x0F
        pitch = max(0, min(127, int(n["pitch"])))
        vel = max(1, min(127, int(n.get("vel", 80))))
        events.append((start, bytes([0x90 | ch, pitch, vel])))
        events.append((start + dur, bytes([0x80 | ch, pitch, 0])))
    events.sort(key=lambda e: (e[0], e[1][0] & 0xF0 != 0x90))
    body = bytearray()
    last = 0
    for tick, payload in events:
        body.extend(_vlq(tick - last))
        body.extend(payload)
        last = tick
    body.extend(_vlq(0))
    body.extend(bytes([0xFF, 0x2F, 0x00]))
    track = struct.pack(">I", len(body)) + body
    smf = b"MThd" + struct.pack(">IHHH", 6, 0, 1, PPQ) + b"MTrk" + track
    path.write_bytes(smf)


def notes_from_doc(doc: dict) -> list[dict]:
    tracks = {t.get("id"): t for t in (doc.get("tracks") or []) if isinstance(t, dict)}
    out: list[dict] = []
    for clip in doc.get("clips") or []:
        content = clip.get("content") or {}
        if content.get("kind") != "midi":
            continue
        base = int(clip.get("startTick") or 0)
        track = tracks.get(clip.get("trackId")) or {}
        name = str(track.get("name") or track.get("role") or "").lower()
        ch = 0
        if "drum" in name:
            ch = 9
        elif "bass" in name:
            ch = 1
        elif "key" in name or "chord" in name or "harm" in name:
            ch = 2
        for n in content.get("notes") or []:
            if not isinstance(n, dict):
                continue
            out.append(
                {
                    "pitch": int(n.get("pitch") or 60),
                    "start": base + int(n.get("startTick") or 0),
                    "dur": int(n.get("durationTicks") or 120),
                    "vel": int(n.get("velocity") or 80),
                    "ch": ch,
                }
            )
    return out


def gen_tansen(model, plan: dict, seed: int, device: str) -> dict:
    torch.manual_seed(seed)
    packed = tansen_control_from_plan(plan)
    ctrl = torch.tensor([packed["control"]], dtype=torch.float32, device=device)
    g = torch.tensor([packed["genre_id"]], dtype=torch.long, device=device)
    mo = torch.tensor([packed["mood_id"]], dtype=torch.long, device=device)
    k = torch.tensor([packed["key_id"]], dtype=torch.long, device=device)
    steps = model.generate_from_plan(
        plan, control=ctrl, genre_id=g, mood_id=mo, key_id=k, max_new_tokens=256, temperature=1.0
    )
    req = production_plan_to_request(plan)
    return assemble_corpus_document(req, tes1_steps=steps, production_plan=plan, arrangement_seed=seed)


def maybe_wav(midi_path: Path, wav_path: Path) -> str:
    fluidsynth = shutil.which("fluidsynth")
    if not fluidsynth or not SF.is_file():
        return "skipped_no_fluidsynth_or_sf"
    try:
        r = subprocess.run(
            [
                fluidsynth,
                "-ni",
                "-g",
                "0.6",
                "-r",
                "44100",
                "-F",
                str(wav_path),
                str(SF),
                str(midi_path),
            ],
            capture_output=True,
            text=True,
            timeout=120,
        )
        if r.returncode == 0 and wav_path.is_file():
            return "ok"
        return f"fluidsynth_fail:{r.returncode}:{r.stderr[-400:]}"
    except Exception as exc:  # noqa: BLE001
        return f"exception:{exc}"


def main() -> int:
    import argparse

    p = argparse.ArgumentParser()
    p.add_argument("--v2", default=str(ROOT / "outputs" / "tansen" / "exp_real_v2_local_pitch" / "tansen-1.0.0.pt"))
    p.add_argument("--v1", default=str(ROOT / "outputs" / "tansen" / "exp_real_v1_d3" / "tansen-1.0.0.pt"))
    p.add_argument("--data", default=str(ROOT / "outputs" / "datasets" / "tansen_tes1_d3"))
    p.add_argument("--out", default=str(ROOT / "outputs" / "tansen" / "exp_real_v2_local_pitch" / "listen"))
    p.add_argument("--n", type=int, default=5)
    args = p.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    test = json.loads((Path(args.data) / "test.json").read_text())["examples"]
    plans = [e["plan"] for e in test if e.get("plan")][: args.n]
    v2, _ = load_sidecar_model(Path(args.v2), vocab_size=15000, device=device)
    v1, _ = load_sidecar_model(Path(args.v1), vocab_size=15000, device=device)
    index = []
    for i, plan in enumerate(plans):
        seed = 1000 + i
        bpm = int(plan.get("tempoBpm") or 100)
        dest = out / f"plan_{i:02d}"
        dest.mkdir(parents=True, exist_ok=True)
        (dest / "plan.json").write_text(json.dumps(plan, indent=2) + "\n")
        docs = {
            "v2": gen_tansen(v2, plan, seed, device),
            "v1": gen_tansen(v1, plan, seed, device),
            "recipe": generate_project(plan, model=None, production_plan=plan, seed=seed),
        }
        rec = {"planIndex": i, "seed": seed, "wav": {}}
        for name, doc in docs.items():
            midi_path = dest / f"{name}.mid"
            wav_path = dest / f"{name}.wav"
            write_midi(midi_path, notes_from_doc(doc), bpm)
            rec["wav"][name] = maybe_wav(midi_path, wav_path)
        index.append(rec)
    (out / "index.json").write_text(json.dumps(index, indent=2) + "\n")
    print(json.dumps(index, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
