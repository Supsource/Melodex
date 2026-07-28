"""
Minimal CorpusDocument → Standard MIDI File writer (no external deps).

Writes Format 1 SMF with tempo, time signature, and per-track notes.
"""

from __future__ import annotations

import struct
from pathlib import Path
from typing import Any


def _vlq(value: int) -> bytes:
    value = max(0, int(value))
    buffer = value & 0x7F
    out = bytearray()
    while value >> 7:
        value >>= 7
        buffer <<= 8
        buffer |= (value & 0x7F) | 0x80
    while True:
        out.append(buffer & 0xFF)
        if buffer & 0x80:
            buffer >>= 8
        else:
            break
    return bytes(out)


def _encode_track(events: list[tuple[int, bytes]]) -> bytes:
    """events: list of (abs_tick, event_bytes) sorted by tick."""
    events = sorted(events, key=lambda e: e[0])
    body = bytearray()
    last = 0
    for tick, payload in events:
        delta = max(0, tick - last)
        body.extend(_vlq(delta))
        body.extend(payload)
        last = tick
    body.extend(_vlq(0))
    body.extend(b"\xff\x2f\x00")  # end of track
    return b"MTrk" + struct.pack(">I", len(body)) + bytes(body)


def corpus_document_to_midi_bytes(doc: dict[str, Any]) -> bytes:
    timeline = doc.get("timeline") or {}
    ppq = int(timeline.get("ppq") or 480)
    tempo_spans = timeline.get("tempoSpans") or []
    bpm = float(
        next(
            (
                s.get("bpm")
                for s in tempo_spans
                if int(s.get("startTick") or -1) == 0
            ),
            None,
        )
        or (tempo_spans[0].get("bpm") if tempo_spans else None)
        or timeline.get("defaultBpm")
        or 120
    )
    meter = (timeline.get("meterSpans") or [{}])[0]
    num = int(meter.get("numerator") or 4)
    den = int(meter.get("denominator") or 4)
    # MIDI time-sig denominator encoded as power of 2
    den_pow = {1: 0, 2: 1, 4: 2, 8: 3, 16: 4}.get(den, 2)
    us_per_quarter = int(round(60_000_000 / max(bpm, 1e-6)))

    ordered = sorted(
        (doc.get("tracks") or []),
        key=lambda t: int(t.get("order") or 0),
    )

    header_events: list[tuple[int, bytes]] = [
        (0, b"\xff\x51\x03" + struct.pack(">I", us_per_quarter)[1:]),
        (0, bytes([0xFF, 0x58, 0x04, num, den_pow, 24, 8])),
    ]
    track_chunks = [_encode_track(header_events)]

    for track in ordered:
        tid = str(track.get("id"))
        name = str(track.get("name") or tid)
        role = str(track.get("role") or "")
        display = f"{name} [{role}]" if role else name
        name_bytes = display.encode("latin-1", errors="replace")[:120]
        events: list[tuple[int, bytes]] = [
            (0, bytes([0xFF, 0x03, len(name_bytes)]) + name_bytes),
        ]
        channel = 9 if "drum" in role.lower() or "percussion" in role.lower() else 0
        events.append((0, bytes([0xC0 | channel, 0])))

        for clip in doc.get("clips") or []:
            if str(clip.get("trackId")) != tid:
                continue
            content = clip.get("content") or {}
            if content.get("kind") not in ("midi", "hybrid"):
                continue
            clip_start = int(clip.get("startTick") or 0)
            for note in content.get("notes") or []:
                start = clip_start + int(note.get("startTick") or 0)
                dur = max(1, int(note.get("durationTicks") or 1))
                pitch = max(0, min(127, int(note.get("pitch") or 60)))
                vel = max(1, min(127, int(note.get("velocity") or 80)))
                events.append((start, bytes([0x90 | channel, pitch, vel])))
                events.append(
                    (start + dur, bytes([0x80 | channel, pitch, max(1, vel)]))
                )

        track_chunks.append(_encode_track(events))

    n_tracks = len(track_chunks)
    header = b"MThd" + struct.pack(">IHHH", 6, 1, n_tracks, ppq)
    return header + b"".join(track_chunks)


def write_corpus_midi(doc: dict[str, Any], path: str | Path) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(corpus_document_to_midi_bytes(doc))
    return path
