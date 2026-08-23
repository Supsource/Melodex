#!/usr/bin/env python3
"""MIDI Copilot sidecar — deterministic scale-aware continuation (v1 rules)."""
import hashlib
import json
import random
import sys

SCALES = {
    'major': [0, 2, 4, 5, 7, 9, 11],
    'minor': [0, 2, 3, 5, 7, 8, 10],
    'dorian': [0, 2, 3, 5, 7, 9, 10],
    'phrygian': [0, 1, 3, 5, 7, 8, 10],
    'lydian': [0, 2, 4, 6, 7, 9, 11],
}
NOTE_NAMES = {
    'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11,
    'C#': 1, 'Db': 1, 'D#': 3, 'Eb': 3, 'F#': 6, 'Gb': 6,
    'G#': 8, 'Ab': 8, 'A#': 10, 'Bb': 10,
}
CHORD_TONES_MAJOR = {0, 4, 7}
CHORD_TONES_MINOR = {0, 3, 7}
PIANO_MIN = 36
PIANO_MAX = 84


def root_pc(key: str) -> int:
    k = key.strip()
    if k in NOTE_NAMES:
        return NOTE_NAMES[k]
    k1 = k[0].upper() + k[1:] if k else k
    return NOTE_NAMES.get(k1, NOTE_NAMES['C'])


def seed_from_payload(data: dict) -> int:
    raw = json.dumps(
        {
            'notes': data.get('notes') or [],
            'key': data.get('key'),
            'scale': data.get('scale'),
            'noteCount': data.get('noteCount'),
        },
        sort_keys=True,
        separators=(',', ':'),
    )
    return int(hashlib.sha256(raw.encode('utf-8')).hexdigest()[:16], 16)


def scale_pool(root: int, intervals: list[int], center: int) -> list[int]:
    pcs = {(root + i) % 12 for i in intervals}
    lo = max(PIANO_MIN, center - 12)
    hi = min(PIANO_MAX, center + 12)
    return [p for p in range(lo, hi + 1) if (p % 12) in pcs]


def predict(data: dict) -> list[dict]:
    notes = data.get('notes') or []
    if not notes:
        return []
    rng = random.Random(seed_from_payload(data))
    key = data.get('key', 'C')
    scale = (data.get('scale') or 'major').lower()
    ppq = int(data.get('ppq', 480))
    note_count = max(1, min(int(data.get('noteCount') or 8), 32))
    last = max(notes, key=lambda n: n['startTick'] + n['durationTicks'])
    last_end = last['startTick'] + last['durationTicks']
    last_pitch = int(last['pitch'])
    intervals = SCALES.get(scale, SCALES['major'])
    root = root_pc(str(key))
    pool = scale_pool(root, intervals, last_pitch)
    chord_pcs = {(root + pc) % 12 for pc in (CHORD_TONES_MINOR if 'minor' in scale else CHORD_TONES_MAJOR)}
    suggestions = []
    tick = last_end
    dur = max(1, ppq // 2)
    cur = last_pitch
    phrase = 4
    for i in range(note_count):
        if i and i % phrase == 0:
            tick += dur  # rest between phrases
        candidates = pool or [cur]
        near = [p for p in candidates if abs(p - cur) <= 3] or candidates
        chord = [p for p in near if (p % 12) in chord_pcs]
        weighted = (chord * 3 + near) if chord else near
        p = rng.choice(weighted)
        if rng.random() < 0.2:
            dur = max(1, ppq // 4)
        elif rng.random() < 0.15:
            dur = ppq
        else:
            dur = max(1, ppq // 2)
        vel = max(40, min(120, int(last.get('velocity', 90) * (0.92 - (i % phrase) * 0.04))))
        suggestions.append({
            'pitch': p,
            'startTick': int(tick),
            'durationTicks': int(dur),
            'velocity': vel,
        })
        tick += dur
        cur = p
    return suggestions


if __name__ == '__main__':
    payload = json.loads(sys.stdin.read() or '{}')
    print(json.dumps({'suggestions': predict(payload)}))
