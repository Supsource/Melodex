import { createHash } from 'node:crypto';

import type { MidiCopilotPredictNote, MidiCopilotPredictPayload, MidiCopilotPredictResult } from '../../common/types';

const SCALES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11]
};

const NOTE_NAMES: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
  'C#': 1,
  Db: 1,
  'D#': 3,
  Eb: 3,
  'F#': 6,
  Gb: 6,
  'G#': 8,
  Ab: 8,
  'A#': 10,
  Bb: 10
};

const CHORD_TONES_MAJOR = new Set([0, 4, 7]);
const CHORD_TONES_MINOR = new Set([0, 3, 7]);
const PIANO_MIN = 36;
const PIANO_MAX = 84;

function rootPc(key: string): number {
  const k = key.trim();
  if (k in NOTE_NAMES) {
    return NOTE_NAMES[k]!;
  }
  const k1 = k.length > 0 ? k[0]!.toUpperCase() + k.slice(1) : k;
  return NOTE_NAMES[k1] ?? NOTE_NAMES.C!;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFromPayload(data: MidiCopilotPredictPayload): number {
  const raw = JSON.stringify({
    clipLengthTicks: data.clipLengthTicks,
    key: data.key,
    noteCount: data.noteCount,
    notes: data.notes ?? [],
    scale: data.scale
  });
  const hex = createHash('sha256').update(raw).digest('hex').slice(0, 8);
  return Number.parseInt(hex, 16) >>> 0;
}

function scalePool(root: number, intervals: number[], center: number): number[] {
  const pcs = new Set(intervals.map((interval) => (root + interval) % 12));
  const lo = Math.max(PIANO_MIN, center - 12);
  const hi = Math.min(PIANO_MAX, center + 12);
  const out: number[] = [];
  for (let pitch = lo; pitch <= hi; pitch += 1) {
    if (pcs.has(pitch % 12)) {
      out.push(pitch);
    }
  }
  return out;
}

function soundingPitches(notes: MidiCopilotPredictNote[], tick: number): Set<number> {
  const sounding = new Set<number>();
  for (const note of notes) {
    const start = note.startTick;
    const end = start + Math.max(1, note.durationTicks);
    if (start <= tick && tick < end) {
      sounding.add(note.pitch);
    }
  }
  return sounding;
}

function pitchFree(notes: MidiCopilotPredictNote[], pitch: number, start: number, dur: number): boolean {
  const end = start + dur;
  for (const note of notes) {
    if (note.pitch !== pitch) {
      continue;
    }
    const ns = note.startTick;
    const ne = ns + Math.max(1, note.durationTicks);
    if (start < ne && end > ns) {
      return false;
    }
  }
  return true;
}

function pick<T>(rng: () => number, items: T[]): T | undefined {
  if (items.length === 0) {
    return undefined;
  }
  return items[Math.floor(rng() * items.length)]!;
}

function pickPitch(
  rng: () => number,
  pool: number[],
  cur: number,
  chordPcs: Set<number>,
  forbidden: Set<number>
): number | undefined {
  const source = pool.length > 0 ? pool : [cur];
  let candidates = source.filter((pitch) => !forbidden.has(pitch));
  if (candidates.length === 0) {
    candidates = source.filter((pitch) => pitch !== cur);
    if (candidates.length === 0) {
      candidates = [...source];
    }
  }
  if (candidates.length === 0) {
    return undefined;
  }
  const near = candidates.filter((pitch) => Math.abs(pitch - cur) <= 5);
  const nearPool = near.length > 0 ? near : candidates;
  const chord = nearPool.filter((pitch) => chordPcs.has(pitch % 12));
  const weighted = chord.length > 0 ? [...chord, ...chord, ...chord, ...nearPool] : nearPool;
  return pick(rng, weighted);
}

export function predictMidiCopilot(data: MidiCopilotPredictPayload): MidiCopilotPredictNote[] {
  const notes = data.notes ?? [];
  if (notes.length === 0) {
    return [];
  }
  const rng = mulberry32(seedFromPayload(data));
  const key = data.key || 'C';
  const scale = (data.scale || 'major').toLowerCase();
  const ppq = Math.max(1, Math.trunc(data.ppq || 480));
  const noteCount = Math.max(1, Math.min(Math.trunc(data.noteCount || 8), 32));
  const last = notes.reduce((best, note) =>
    note.startTick + note.durationTicks > best.startTick + best.durationTicks ? note : best
  );
  const lastEnd = Math.trunc(last.startTick) + Math.trunc(last.durationTicks);
  const lastPitch = Math.trunc(last.pitch);
  let clipLen = Math.trunc(data.clipLengthTicks || lastEnd + ppq * 4);
  clipLen = Math.max(ppq, clipLen);
  const intervals = SCALES[scale] ?? SCALES.major!;
  const root = rootPc(String(key));
  const pool = scalePool(root, intervals, lastPitch);
  const chordSource = scale.includes('minor') ? CHORD_TONES_MINOR : CHORD_TONES_MAJOR;
  const chordPcs = new Set([...chordSource].map((pc) => (root + pc) % 12));
  const suggestions: MidiCopilotPredictNote[] = [];
  const occupied: MidiCopilotPredictNote[] = [...notes];
  const dur = Math.max(1, Math.min(Math.floor(ppq / 2), clipLen));
  let cur = lastPitch;
  let tick = lastEnd + dur <= clipLen ? lastEnd : 0;
  const phrase = 4;

  const emit = (start: number, pitch: number, length: number, vel: number): boolean => {
    const clipped = Math.max(1, Math.min(length, clipLen - start));
    if (clipped < 1 || start < 0 || start >= clipLen) {
      return false;
    }
    if (!pitchFree(occupied, pitch, start, clipped)) {
      return false;
    }
    const item: MidiCopilotPredictNote = {
      pitch,
      startTick: Math.trunc(start),
      durationTicks: Math.trunc(clipped),
      velocity: vel
    };
    suggestions.push(item);
    occupied.push(item);
    return true;
  };

  let i = 0;
  let guard = 0;
  while (suggestions.length < noteCount && guard < noteCount * 24) {
    guard += 1;
    if (i !== 0 && i % phrase === 0) {
      tick += dur;
    }
    if (tick >= clipLen) {
      break;
    }
    let length = dur;
    if (rng() < 0.2) {
      length = Math.max(1, Math.floor(ppq / 4));
    } else if (rng() < 0.15) {
      length = ppq;
    }
    length = Math.max(1, Math.min(length, clipLen - tick));
    const forbidden = soundingPitches(occupied, tick);
    const pitch = pickPitch(rng, pool, cur, chordPcs, forbidden);
    const vel = Math.max(40, Math.min(120, Math.trunc((last.velocity ?? 90) * (0.92 - (i % phrase) * 0.04))));
    if (pitch !== undefined && emit(tick, pitch, length, vel)) {
      cur = pitch;
      tick += length;
      i += 1;
    } else {
      tick += Math.max(1, Math.floor(ppq / 4));
    }
  }

  if (suggestions.length < noteCount) {
    let onsets = [
      ...new Set(
        notes
          .map((note) => Math.trunc(note.startTick))
          .filter((start) => start >= 0 && start < clipLen)
      )
    ].sort((a, b) => a - b);
    onsets = onsets.slice(-6);
    if (onsets.length === 0) {
      onsets = [0];
    }
    for (const start of onsets) {
      if (suggestions.length >= noteCount) {
        break;
      }
      const length = Math.max(1, Math.min(Math.floor(ppq / 2), clipLen - start));
      const forbidden = soundingPitches(occupied, start);
      const pitch = pickPitch(rng, pool, lastPitch, chordPcs, forbidden);
      const vel = Math.max(40, Math.min(110, Math.trunc((last.velocity ?? 90) * 0.85)));
      if (pitch !== undefined) {
        emit(start, pitch, length, vel);
      }
    }
  }

  return suggestions.slice(0, noteCount);
}

export function runMidiCopilotPredictTs(payload: MidiCopilotPredictPayload): MidiCopilotPredictResult {
  return { suggestions: predictMidiCopilot(payload) };
}
