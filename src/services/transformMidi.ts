/**
 * Generic MIDI transform with enforced preservation.
 *
 * This module executes operations the agent chose. It never interprets what a
 * user meant. Preservation constraints are verified by comparing the note data
 * before and after; a violated constraint or a no-op fails the transform and
 * nothing is applied.
 */
import { resolveClipNotes } from '../common/patterns';
import { getClipStartBar } from '../common/project';
import { getTrackClips, setTrackClips } from '../common/tracks';
import type { Clip, MidiNoteEvent, MusicProject, Track } from '../common/types';
import { describeNoteStats, placeTrackNotes, type PlacedNote } from './midiAnalysis';
import { ticksPerBarFromTimeSignature } from './projectLookup';

export type PreserveKind = 'rhythm' | 'pitch' | 'velocity' | 'note_count' | 'outside_target';
export const PRESERVE_KINDS: PreserveKind[] = ['rhythm', 'pitch', 'velocity', 'note_count', 'outside_target'];

export interface NoteSelector {
  pitchMin?: number;
  pitchMax?: number;
  /** 1-based beats within the bar (e.g. 1, 3, 2.5) that selected notes must start on. */
  onBeats?: number[];
  /** Keep every Nth selected note (1 = all), in time order. */
  everyNth?: number;
}

export type TransformOp =
  | { op: 'transpose'; semitones: number }
  | { op: 'set_pitches'; pitches: number[] }
  | { op: 'nudge'; ticks: number }
  | { op: 'scale_duration'; factor: number }
  | { op: 'velocity'; mode: 'add' | 'scale' | 'set'; value: number }
  | { op: 'quantize'; gridTicks: number; strength?: number }
  | { op: 'swing'; ticks: number }
  | { op: 'set_durations'; beats: number[] }
  | { op: 'remove' }
  | { op: 'add'; notes: Array<{ bar: number; beat: number; pitch: number; durationBeats: number; velocity?: number }> };

export interface TransformRequest {
  startBar?: number | undefined;
  endBar?: number | undefined;
  /** Restrict the selection to notes of these clips. */
  clipIds?: string[] | undefined;
  select?: NoteSelector | undefined;
  operations: TransformOp[];
  preserve?: PreserveKind[] | undefined;
  requireChange?: boolean | undefined;
}

export type TransformResult =
  | { ok: true; project: MusicProject; touchedNotes: number; report: string }
  | { ok: false; error: string };

interface WorkNote {
  clipId: string;
  note: MidiNoteEvent;
  abs: number;
  selected: boolean;
  removed: boolean;
  isNew: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function sortedKey(notes: PlacedNote[], kind: PreserveKind): string {
  const ordered = [...notes].sort((a, b) => a.absTick - b.absTick || a.pitch - b.pitch);
  switch (kind) {
    case 'rhythm':
      return ordered.map((n) => `${n.absTick}:${n.durationTicks}`).join('|');
    case 'pitch':
      return ordered.map((n) => n.pitch).join(',');
    case 'velocity':
      return ordered.map((n) => n.velocity).join(',');
    case 'note_count':
      return String(ordered.length);
    default:
      return ordered.map((n) => `${n.absTick}:${n.durationTicks}:${n.pitch}:${n.velocity}`).join('|');
  }
}

export function transformTrackMidi(project: MusicProject, track: Track, req: TransformRequest): TransformResult {
  if (!Array.isArray(req.operations) || req.operations.length === 0) {
    return { ok: false, error: 'operations must contain at least one operation.' };
  }
  const tpb = ticksPerBarFromTimeSignature(project.timeSignature);
  const startBar = req.startBar !== undefined ? Math.max(1, Math.round(req.startBar)) : 1;
  const endBar = req.endBar !== undefined ? Math.round(req.endBar) : Number.MAX_SAFE_INTEGER;
  if (endBar < startBar) return { ok: false, error: `endBar ${endBar} is before startBar ${startBar}.` };
  const scopeStart = (startBar - 1) * tpb;
  const scopeEnd = endBar === Number.MAX_SAFE_INTEGER ? Number.MAX_SAFE_INTEGER : endBar * tpb;

  const clips = getTrackClips(track);
  const clipFilter = req.clipIds && req.clipIds.length > 0 ? new Set(req.clipIds) : null;
  if (clipFilter) {
    const unknown = [...clipFilter].filter((id) => !clips.some((c) => c.id === id));
    if (unknown.length > 0) return { ok: false, error: `Unknown clip id(s) on this track: ${unknown.join(', ')}.` };
  }
  const work: WorkNote[] = [];
  const clipById = new Map<string, Clip>();
  for (const clip of clips) {
    clipById.set(clip.id, clip);
    const base = (getClipStartBar(clip) - 1) * tpb;
    for (const n of resolveClipNotes(clip, project)) {
      const abs = base + n.startTick;
      work.push({ clipId: clip.id, note: { ...n }, abs, selected: abs >= scopeStart && abs < scopeEnd && (!clipFilter || clipFilter.has(clip.id)), removed: false, isNew: false });
    }
  }

  // Selector narrows the selection.
  const sel = req.select ?? {};
  let counter = 0;
  for (const w of [...work].sort((a, b) => a.abs - b.abs || a.note.pitch - b.note.pitch)) {
    if (!w.selected) continue;
    const beat = (w.abs % tpb) / 480 + 1;
    let keep = true;
    if (sel.pitchMin !== undefined && w.note.pitch < sel.pitchMin) keep = false;
    if (sel.pitchMax !== undefined && w.note.pitch > sel.pitchMax) keep = false;
    if (sel.onBeats && sel.onBeats.length > 0 && !sel.onBeats.some((b) => Math.abs(b - beat) < 0.01)) keep = false;
    if (keep && sel.everyNth && sel.everyNth > 1) {
      keep = counter % Math.round(sel.everyNth) === 0;
      counter += 1;
    }
    w.selected = keep;
  }
  const selectedCount = work.filter((w) => w.selected).length;

  const clipBounds = (clipId: string) => {
    const c = clipById.get(clipId)!;
    const start = (getClipStartBar(c) - 1) * tpb;
    return { start, end: start + c.lengthBars * tpb };
  };

  for (const op of req.operations) {
    const targets = () => work.filter((w) => w.selected && !w.removed);
    switch (op.op) {
      case 'transpose': {
        if (!Number.isFinite(op.semitones)) return { ok: false, error: 'transpose needs numeric semitones.' };
        for (const w of targets()) w.note.pitch = clamp(Math.round(w.note.pitch + op.semitones), 0, 127);
        break;
      }
      case 'set_pitches': {
        if (!Array.isArray(op.pitches) || op.pitches.length === 0 || op.pitches.some((p) => !Number.isFinite(p) || p < 0 || p > 127)) {
          return { ok: false, error: 'set_pitches needs a non-empty array of MIDI pitches 0-127.' };
        }
        const ordered = targets().sort((a, b) => a.abs - b.abs || a.note.pitch - b.note.pitch);
        ordered.forEach((w, i) => {
          w.note.pitch = Math.round(op.pitches[i % op.pitches.length]!);
        });
        break;
      }
      case 'nudge': {
        if (!Number.isFinite(op.ticks)) return { ok: false, error: 'nudge needs numeric ticks.' };
        for (const w of targets()) {
          const b = clipBounds(w.clipId);
          const next = w.abs + Math.round(op.ticks);
          if (next < b.start || next + w.note.durationTicks > b.end) {
            return { ok: false, error: `nudge of ${op.ticks} ticks moves a note outside its clip (bar ${Math.floor(w.abs / tpb) + 1}).` };
          }
          w.abs = next;
          w.note.startTick = next - b.start;
        }
        break;
      }
      case 'scale_duration': {
        if (!(op.factor > 0)) return { ok: false, error: 'scale_duration needs factor > 0.' };
        for (const w of targets()) {
          const b = clipBounds(w.clipId);
          w.note.durationTicks = Math.max(1, Math.min(Math.round(w.note.durationTicks * op.factor), b.end - w.abs));
        }
        break;
      }
      case 'velocity': {
        if (!Number.isFinite(op.value)) return { ok: false, error: 'velocity needs a numeric value.' };
        for (const w of targets()) {
          const v = op.mode === 'add' ? w.note.velocity + op.value : op.mode === 'scale' ? w.note.velocity * op.value : op.value;
          w.note.velocity = clamp(Math.round(v), 1, 127);
        }
        break;
      }
      case 'quantize': {
        if (!(op.gridTicks > 0)) return { ok: false, error: 'quantize needs gridTicks > 0 (480 = one beat).' };
        const strength = clamp(op.strength ?? 1, 0, 1);
        for (const w of targets()) {
          const b = clipBounds(w.clipId);
          const rel = w.abs - b.start;
          const snapped = Math.round(rel / op.gridTicks) * op.gridTicks;
          const target = b.start + Math.round(rel + (snapped - rel) * strength);
          const next = clamp(target, b.start, b.end - 1);
          w.abs = next;
          w.note.startTick = next - b.start;
          w.note.durationTicks = Math.max(1, Math.min(w.note.durationTicks, b.end - next));
        }
        break;
      }
      case 'swing': {
        if (!Number.isFinite(op.ticks)) return { ok: false, error: 'swing needs numeric ticks (delay applied to off-beat eighth notes).' };
        for (const w of targets()) {
          const inBeat = ((w.abs % 480) + 480) % 480;
          if (Math.abs(inBeat - 240) > 30) continue;
          const b = clipBounds(w.clipId);
          const next = w.abs + Math.round(op.ticks);
          if (next < b.start || next >= b.end) continue;
          w.abs = next;
          w.note.startTick = next - b.start;
          w.note.durationTicks = Math.max(1, Math.min(w.note.durationTicks, b.end - next));
        }
        break;
      }
      case 'set_durations': {
        if (!Array.isArray(op.beats) || op.beats.length === 0 || op.beats.some((x) => !(x > 0))) {
          return { ok: false, error: 'set_durations needs a non-empty array of beat lengths > 0.' };
        }
        const ordered = targets().sort((a, b) => a.abs - b.abs || a.note.pitch - b.note.pitch);
        ordered.forEach((w, i) => {
          const b = clipBounds(w.clipId);
          w.note.durationTicks = Math.max(1, Math.min(Math.round(op.beats[i % op.beats.length]! * 480), b.end - w.abs));
        });
        break;
      }
      case 'remove': {
        for (const w of targets()) w.removed = true;
        break;
      }
      case 'add': {
        if (!Array.isArray(op.notes) || op.notes.length === 0) return { ok: false, error: 'add needs a non-empty notes array.' };
        for (const [i, n] of op.notes.entries()) {
          if (![n.bar, n.beat, n.pitch, n.durationBeats].every(Number.isFinite) || n.pitch < 0 || n.pitch > 127 || n.durationBeats <= 0) {
            return { ok: false, error: `add note ${i} is invalid (needs bar, beat, pitch 0-127, durationBeats > 0).` };
          }
          const abs = Math.round((n.bar - 1) * tpb + (n.beat - 1) * 480);
          const host = clips.find((c) => {
            const b = clipBounds(c.id);
            return abs >= b.start && abs < b.end;
          });
          if (!host) return { ok: false, error: `add note ${i}: no clip on this track covers bar ${n.bar}.` };
          const b = clipBounds(host.id);
          const dur = Math.max(1, Math.min(Math.round(n.durationBeats * 480), b.end - abs));
          work.push({
            clipId: host.id,
            abs,
            selected: true,
            removed: false,
            isNew: true,
            note: {
              id: `tm${Date.now().toString(36)}${i}`.slice(0, 16),
              pitch: Math.round(n.pitch),
              startTick: abs - b.start,
              durationTicks: dur,
              velocity: clamp(Math.round(n.velocity ?? 90), 1, 127),
              channel: host.notes?.[0]?.channel ?? (track.type === 'drums' ? 9 : 0)
            }
          });
        }
        break;
      }
      default:
        return { ok: false, error: `Unknown operation "${(op as { op: string }).op}".` };
    }
  }

  // Build the candidate project.
  const now = new Date().toISOString();
  const nextClips = clips.map((clip) => {
    const mine = work.filter((w) => w.clipId === clip.id && !w.removed).map((w) => w.note);
    mine.sort((a, b) => a.startTick - b.startTick || a.pitch - b.pitch);
    // Materialise pattern-linked clips so the edit lives on this clip only.
    const { patternRef: _patternRef, ...rest } = clip;
    return { ...rest, notes: mine, updatedAt: now } as Clip;
  });
  const candidate: MusicProject = {
    ...project,
    tracks: project.tracks.map((t) => (t.id === track.id ? setTrackClips(t, nextClips) : t)),
    updatedAt: now
  };
  const nextTrack = candidate.tracks.find((t) => t.id === track.id)!;

  // Verification against real before/after data.
  const inScope = (n: PlacedNote) => n.absTick >= scopeStart && n.absTick < scopeEnd;
  const beforeAll = placeTrackNotes(project, track);
  const afterAll = placeTrackNotes(candidate, nextTrack);
  const beforeScope = beforeAll.filter(inScope);
  const afterScope = afterAll.filter(inScope);
  const violations: string[] = [];
  for (const kind of req.preserve ?? []) {
    if (!PRESERVE_KINDS.includes(kind)) return { ok: false, error: `Unknown preserve kind "${kind}". Use: ${PRESERVE_KINDS.join(', ')}.` };
    if (kind === 'outside_target') {
      const b = beforeAll.filter((n) => !inScope(n));
      const a = afterAll.filter((n) => !inScope(n));
      if (sortedKey(b, kind) !== sortedKey(a, kind)) violations.push('notes outside the target range changed');
    } else if (sortedKey(beforeScope, kind) !== sortedKey(afterScope, kind)) {
      violations.push(`${kind} was not preserved`);
    }
  }
  if (violations.length > 0) {
    return { ok: false, error: `Nothing applied: ${violations.join('; ')}. Adjust the operations so the preserved properties stay identical.` };
  }
  const changed = sortedKey(beforeAll, 'outside_target') !== sortedKey(afterAll, 'outside_target');
  if (req.requireChange !== false && !changed) {
    return { ok: false, error: `Nothing applied: the operations produced no difference in the ${selectedCount} selected note(s).` };
  }

  const removed = work.filter((w) => w.removed).length;
  const added = work.filter((w) => w.isNew).length;
  const bs = describeNoteStats(beforeScope);
  const as = describeNoteStats(afterScope);
  const state = (kind: PreserveKind) => {
    const same = sortedKey(beforeScope, kind) === sortedKey(afterScope, kind);
    return same ? ((req.preserve ?? []).includes(kind) ? 'preserved' : 'unchanged') : 'changed';
  };
  const outsideSame = sortedKey(beforeAll.filter((n) => !inScope(n)), 'outside_target') === sortedKey(afterAll.filter((n) => !inScope(n)), 'outside_target');
  const report = [
    `Transformed ${selectedCount} note(s) on "${track.name}" (bars ${startBar}–${endBar === Number.MAX_SAFE_INTEGER ? 'end' : endBar}); removed ${removed}, added ${added}. Applied to the working project.`,
    `notes: ${bs.count} → ${as.count}`,
    `pitch range: ${bs.pitch} → ${as.pitch}`,
    `duration (beats): ${bs.durationBeats} → ${as.durationBeats}`,
    `velocity: ${bs.velocity} → ${as.velocity}`,
    `constraints: rhythm ${state('rhythm')}; pitch ${state('pitch')}; velocity ${state('velocity')}; note_count ${state('note_count')}; outside_target ${outsideSame ? 'preserved' : 'changed'}`,
    `(Use inspect_midi to read the resulting notes.)`
  ].join('\n');
  return {
    ok: true,
    project: candidate,
    touchedNotes: selectedCount,
    report
  };
}
