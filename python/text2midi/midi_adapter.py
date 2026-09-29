"""Convert a symusic Score (Text2MIDI output) into Melodex-shaped JSON.

Pure technical conversion: ticks are re-based to a fixed PPQ of 480 (Melodex's
resolution). No musical decisions are made here.
"""
from __future__ import annotations

import base64
from typing import Any

PPQ = 480


def _rescale(t: int, src_tpq: int) -> int:
    return int(round(t * PPQ / src_tpq))


def score_to_json(score: Any, midi_bytes: bytes | None = None) -> dict[str, Any]:
    src_tpq = int(score.ticks_per_quarter) or PPQ
    tempos = [{"tick": _rescale(int(t.time), src_tpq), "bpm": float(t.qpm)} for t in score.tempos]
    sigs = [
        {"tick": _rescale(int(s.time), src_tpq), "numerator": int(s.numerator), "denominator": int(s.denominator)}
        for s in score.time_signatures
    ]
    tracks = []
    for idx, tr in enumerate(score.tracks):
        notes = [
            {
                "pitch": int(n.pitch),
                "startTick": _rescale(int(n.time), src_tpq),
                "durationTicks": max(1, _rescale(int(n.duration), src_tpq)),
                "velocity": int(n.velocity),
            }
            for n in tr.notes
        ]
        notes.sort(key=lambda n: (n["startTick"], n["pitch"]))
        tracks.append(
            {
                "index": idx,
                "name": str(tr.name or ""),
                "program": int(tr.program),
                "isDrum": bool(tr.is_drum),
                "notes": notes,
            }
        )
    out: dict[str, Any] = {"ppq": PPQ, "tempos": tempos, "timeSignatures": sigs, "tracks": tracks}
    if midi_bytes is not None:
        out["midiBase64"] = base64.b64encode(midi_bytes).decode("ascii")
    return out


def score_to_bytes(score: Any) -> bytes:
    return bytes(score.dumps_midi())
