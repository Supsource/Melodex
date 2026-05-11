#!/usr/bin/env python3
"""
MIDI Copilot sidecar — reads JSON from stdin, writes prediction JSON to stdout.
Input: { "notes": [{pitch, startTick, durationTicks, velocity}], "key": "F", "scale": "minor", "bpm": 85, "ppq": 480 }
Output: { "suggestions": [{pitch, startTick, durationTicks, velocity}] }

For now: implement a rule-based fallback using scale-aware continuation.
Replace model inference with ONNX or tiny transformer when model is available.
"""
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


def root_pc(key: str) -> int:
    k = key.strip()
    if k in NOTE_NAMES:
        return NOTE_NAMES[k]
    k1 = k[0].upper() + k[1:] if k else k
    return NOTE_NAMES.get(k1, NOTE_NAMES['C'])


def scale_pitches_near(root: int, scale_intervals: list[int], center_pitch: int) -> list[int]:
    pcs = {(root + i) % 12 for i in scale_intervals}
    lo = max(PIANO_MIN, center_pitch - 12)
    hi = min(PIANO_MAX, center_pitch + 12)
    return [p for p in range(lo, hi + 1) if (p % 12) in pcs]


PIANO_MIN = 0
PIANO_MAX = 127


def predict(data: dict) -> list[dict]:
    notes = data.get('notes') or []
    if not notes:
        return []
    key = data.get('key', 'C')
    scale = (data.get('scale') or 'major').lower()
    ppq = int(data.get('ppq', 480))
    note_count = int(data.get('noteCount') or 8)
    note_count = max(1, min(note_count, 32))

    last = max(notes, key=lambda n: n['startTick'] + n['durationTicks'])
    last_end = last['startTick'] + last['durationTicks']
    last_pitch = int(last['pitch'])
    intervals = SCALES.get(scale, SCALES['major'])
    root = root_pc(str(key))
    pool = scale_pitches_near(root, intervals, last_pitch)

    suggestions: list[dict] = []
    tick = last_end
    dur = max(1, ppq // 2)
    cur_pitch = last_pitch

    for _ in range(note_count):
        if pool:
            steps = [x for x in pool if abs(x - cur_pitch) <= 2]
            choices = steps or pool
            p = random.choice(choices)
        else:
            p = cur_pitch
        v = max(1, min(127, int(last.get('velocity', 90) * 0.85)))
        suggestions.append({
            'pitch': p,
            'startTick': int(tick),
            'durationTicks': int(dur),
            'velocity': v,
        })
        tick += dur
        cur_pitch = p

    return suggestions


if __name__ == '__main__':
    payload = json.loads(sys.stdin.read() or '{}')
    result = {'suggestions': predict(payload)}
    print(json.dumps(result))
