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
            'clipLengthTicks': data.get('clipLengthTicks'),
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


def sounding_pitches(notes: list[dict], tick: int) -> set[int]:
    sounding = set()
    for n in notes:
        start = int(n['startTick'])
        end = start + max(1, int(n['durationTicks']))
        if start <= tick < end:
            sounding.add(int(n['pitch']))
    return sounding


def pitch_free(notes: list[dict], pitch: int, start: int, dur: int) -> bool:
    end = start + dur
    for n in notes:
        if int(n['pitch']) != pitch:
            continue
        ns = int(n['startTick'])
        ne = ns + max(1, int(n['durationTicks']))
        if start < ne and end > ns:
            return False
    return True


def pick_pitch(rng, pool, cur, chord_pcs, forbidden):
    candidates = [p for p in (pool or [cur]) if p not in forbidden]
    if not candidates:
        candidates = [p for p in (pool or [cur]) if p != cur] or pool or [cur]
    if not candidates:
        return None
    near = [p for p in candidates if abs(p - cur) <= 5] or candidates
    chord = [p for p in near if (p % 12) in chord_pcs]
    weighted = (chord * 3 + near) if chord else near
    return rng.choice(weighted)


def predict(data: dict) -> list[dict]:
    notes = data.get('notes') or []
    if not notes:
        return []
    rng = random.Random(seed_from_payload(data))
    key = data.get('key', 'C')
    scale = (data.get('scale') or 'major').lower()
    ppq = max(1, int(data.get('ppq', 480)))
    note_count = max(1, min(int(data.get('noteCount') or 8), 32))
    last = max(notes, key=lambda n: n['startTick'] + n['durationTicks'])
    last_end = int(last['startTick']) + int(last['durationTicks'])
    last_pitch = int(last['pitch'])
    clip_len = int(data.get('clipLengthTicks') or last_end + ppq * 4)
    clip_len = max(ppq, clip_len)
    intervals = SCALES.get(scale, SCALES['major'])
    root = root_pc(str(key))
    pool = scale_pool(root, intervals, last_pitch)
    chord_pcs = {(root + pc) % 12 for pc in (CHORD_TONES_MINOR if 'minor' in scale else CHORD_TONES_MAJOR)}
    suggestions: list[dict] = []
    occupied = list(notes)
    dur = max(1, min(ppq // 2, clip_len))
    cur = last_pitch
    tick = last_end if last_end + dur <= clip_len else 0
    phrase = 4

    def emit(start: int, pitch: int, length: int, vel: int) -> bool:
        length = max(1, min(length, clip_len - start))
        if length < 1 or start < 0 or start >= clip_len:
            return False
        if not pitch_free(occupied, pitch, start, length):
            return False
        item = {
            'pitch': pitch,
            'startTick': int(start),
            'durationTicks': int(length),
            'velocity': vel,
        }
        suggestions.append(item)
        occupied.append(item)
        return True

    i = 0
    guard = 0
    while len(suggestions) < note_count and guard < note_count * 24:
        guard += 1
        if i and i % phrase == 0:
            tick += dur
        if tick >= clip_len:
            break
        length = dur
        if rng.random() < 0.2:
            length = max(1, ppq // 4)
        elif rng.random() < 0.15:
            length = ppq
        length = max(1, min(length, clip_len - tick))
        forbidden = sounding_pitches(occupied, tick)
        pitch = pick_pitch(rng, pool, cur, chord_pcs, forbidden)
        vel = max(40, min(120, int(last.get('velocity', 90) * (0.92 - (i % phrase) * 0.04))))
        if pitch is not None and emit(tick, pitch, length, vel):
            cur = pitch
            tick += length
            i += 1
        else:
            tick += max(1, ppq // 4)

    if len(suggestions) < note_count:
        onsets = sorted({int(n['startTick']) for n in notes if 0 <= int(n['startTick']) < clip_len})
        onsets = onsets[-6:] or [0]
        for start in onsets:
            if len(suggestions) >= note_count:
                break
            length = max(1, min(ppq // 2, clip_len - start))
            forbidden = sounding_pitches(occupied, start)
            pitch = pick_pitch(rng, pool, last_pitch, chord_pcs, forbidden)
            vel = max(40, min(110, int(last.get('velocity', 90) * 0.85)))
            if pitch is not None:
                emit(start, pitch, length, vel)

    return suggestions[:note_count]


if __name__ == '__main__':
    payload = json.loads(sys.stdin.read() or '{}')
    print(json.dumps({'suggestions': predict(payload)}))
