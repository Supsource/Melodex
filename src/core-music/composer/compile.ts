import type { GenNote } from '../types/note';
import { parsePhrase, stampParseIssues, type ParsedEvent } from './parse';
import { runMusicalChecks } from './musicalChecks';
import type {
  CompileResult,
  ComposerIssue,
  ComposerPhrase,
  ComposerTrackId,
} from './types';

const EPS = 1e-3;
const BEATS_PER_BAR = 4;

const ROLE_VELOCITY: Record<ComposerTrackId, number> = {
  melody: 0.72,
  chords: 0.55,
  bass: 0.8,
  drums: 0.7,
};

const DRUM_VELOCITY: Record<number, number> = {
  36: 0.85,
  38: 0.75,
  42: 0.45,
  46: 0.55,
  39: 0.7,
  37: 0.6,
  45: 0.65,
  47: 0.65,
  50: 0.6,
  54: 0.5,
  49: 0.7,
  51: 0.55,
};

interface TimedNote {
  pitch: number;
  startBeat: number;
  duration: number;
  isDrum: boolean;
}

export function compilePhrase(
  phrase: ComposerPhrase,
  role: ComposerTrackId,
  options?: { sectionId?: string; channel?: number; key?: string },
): CompileResult {
  const sectionId = options?.sectionId ?? '';
  const channel = options?.channel ?? 0;
  const issues: ComposerIssue[] = [];
  const cellBeats = phrase.bars * BEATS_PER_BAR;

  const parsed = parsePhrase(phrase.notation);
  issues.push(...stampParseIssues(parsed.issues, sectionId, role));
  if (!parsed.valid) {
    return { notes: [], durationBeats: cellBeats, issues, valid: false };
  }

  const timed = parsed.explicit
    ? timeExplicit(parsed.events, cellBeats, issues, sectionId, role)
    : timeImplicit(parsed.events, 0, cellBeats, issues, sectionId, role);

  const overflow = timed.some((note) => note.startBeat + note.duration > cellBeats + EPS);
  if (overflow) {
    issues.push({
      sectionId,
      track: role,
      code: 'cell_overflow',
      message: `events exceed the ${phrase.bars}-bar cell (${cellBeats} beats)`,
      severity: 'syntax',
    });
  }

  const syntaxInvalid = issues.some((issue) => issue.severity === 'syntax');
  if (syntaxInvalid) {
    return { notes: [], durationBeats: cellBeats, issues, valid: false };
  }

  const shaped = applyMonophonic(timed, role);
  const notes = toGenNotes(shaped, role, channel, `${sectionId}:${role}:cell`);
  issues.push(...runMusicalChecks({
    role,
    sectionId,
    sectionBars: phrase.bars,
    phrase,
    notes,
    key: options?.key ?? '',
  }));

  return {
    notes,
    durationBeats: cellBeats,
    issues,
    valid: true,
  };
}

export function compilePhraseForSection(
  phrase: ComposerPhrase,
  sectionBars: number,
  role: ComposerTrackId,
  options?: { sectionId?: string; channel?: number; key?: string },
): CompileResult {
  const sectionId = options?.sectionId ?? '';
  const cell = compilePhrase(phrase, role, options);
  if (!cell.valid) {
    return { ...cell, durationBeats: 0 };
  }

  const issues = [...cell.issues];
  const repeatCount = resolveRepeatCount(phrase, sectionBars, issues, sectionId, role);
  if (repeatCount === null) {
    return { notes: [], durationBeats: 0, issues, valid: false };
  }

  const cellBeats = phrase.bars * BEATS_PER_BAR;
  const tiled: GenNote[] = [];
  for (let copy = 0; copy < repeatCount; copy += 1) {
    const offset = copy * cellBeats;
    const isLast = copy === repeatCount - 1;
    const copyNotes = cell.notes.map((note, index) => ({
      ...note,
      startBeat: note.startBeat + offset,
      id: `${sectionId}:${role}:r${copy}:${index}`,
      pitch: shiftPitch(note.pitch, copy, phrase, role),
    }));
    applyCopyVariation(copyNotes, copy, isLast, phrase, cellBeats, offset);
    tiled.push(...copyNotes);
  }

  return {
    notes: tiled,
    durationBeats: repeatCount * cellBeats,
    issues,
    valid: true,
  };
}

function resolveRepeatCount(
  phrase: ComposerPhrase,
  sectionBars: number,
  issues: ComposerIssue[],
  sectionId: string,
  role: ComposerTrackId,
): number | null {
  if (phrase.bars > sectionBars) {
    issues.push({
      sectionId,
      track: role,
      code: 'cell_longer_than_section',
      message: `phrase.bars ${phrase.bars} exceeds section length ${sectionBars}`,
      severity: 'syntax',
    });
    return null;
  }
  const repeat = phrase.repeat ?? 1;
  if (repeat === 'fill') {
    return Math.max(1, Math.floor(sectionBars / phrase.bars));
  }
  if (repeat * phrase.bars > sectionBars) {
    issues.push({
      sectionId,
      track: role,
      code: 'repeat_overflow',
      message: `repeat ${repeat} × ${phrase.bars} bars exceeds section ${sectionBars}`,
      severity: 'syntax',
    });
    return null;
  }
  return repeat;
}

function timeImplicit(
  events: ParsedEvent[],
  start: number,
  window: number,
  issues: ComposerIssue[],
  sectionId: string,
  role: ComposerTrackId,
): TimedNote[] {
  if (events.length === 0) return [];
  const slot = window / events.length;
  const notes: TimedNote[] = [];
  let t = start;
  for (const event of events) {
    if (event.kind === 'rest') {
      t += slot;
      continue;
    }
    if (event.kind === 'hit') {
      const sub = slot / event.repeat;
      for (let i = 0; i < event.repeat; i += 1) {
        notes.push({
          pitch: event.pitch.midi,
          startBeat: t,
          duration: sub,
          isDrum: event.pitch.kind === 'drum',
        });
        t += sub;
      }
      continue;
    }
    if (event.kind === 'chord') {
      for (const pitch of event.pitches) {
        notes.push({
          pitch: pitch.midi,
          startBeat: t,
          duration: slot,
          isDrum: pitch.kind === 'drum',
        });
      }
      t += slot;
      continue;
    }
    notes.push(...timeImplicit(event.events, t, slot, issues, sectionId, role));
    t += slot;
  }
  return notes;
}

function timeExplicit(
  events: ParsedEvent[],
  cellBeats: number,
  issues: ComposerIssue[],
  sectionId: string,
  role: ComposerTrackId,
): TimedNote[] {
  const notes: TimedNote[] = [];
  let t = 0;
  for (const event of events) {
    const duration = eventDuration(event);
    if (duration === undefined) {
      issues.push({
        sectionId,
        track: role,
        code: 'missing_duration',
        message: 'explicit phrases require :duration on every top-level event',
        severity: 'syntax',
      });
      return [];
    }
    if (event.kind === 'rest') {
      t += duration;
      continue;
    }
    if (event.kind === 'hit') {
      for (let i = 0; i < event.repeat; i += 1) {
        notes.push({
          pitch: event.pitch.midi,
          startBeat: t,
          duration,
          isDrum: event.pitch.kind === 'drum',
        });
        t += duration;
      }
      continue;
    }
    if (event.kind === 'chord') {
      for (const pitch of event.pitches) {
        notes.push({
          pitch: pitch.midi,
          startBeat: t,
          duration,
          isDrum: pitch.kind === 'drum',
        });
      }
      t += duration;
      continue;
    }
    if (sequenceHasDuration(event.events)) {
      const inner = timeExplicit(event.events, duration, issues, sectionId, role);
      for (const note of inner) {
        notes.push({ ...note, startBeat: note.startBeat + t });
      }
    } else {
      notes.push(...timeImplicit(event.events, t, duration, issues, sectionId, role));
    }
    t += duration;
  }
  if (t > cellBeats + EPS) {
    issues.push({
      sectionId,
      track: role,
      code: 'cell_overflow',
      message: `explicit durations sum to ${t} beats; cell is ${cellBeats} beats`,
      severity: 'syntax',
    });
  }
  return notes;
}

function eventDuration(event: ParsedEvent): number | undefined {
  return event.duration;
}

function sequenceHasDuration(events: ParsedEvent[]): boolean {
  for (const event of events) {
    if (event.duration !== undefined) return true;
    if (event.kind === 'group' && sequenceHasDuration(event.events)) return true;
  }
  return false;
}

function applyMonophonic(notes: TimedNote[], role: ComposerTrackId): TimedNote[] {
  if (role !== 'melody' && role !== 'bass') return notes;
  const ordered = [...notes].sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
  const result: TimedNote[] = [];
  const gap = 0.03;
  for (const note of ordered) {
    const previous = result[result.length - 1];
    if (previous && previous.startBeat + previous.duration > note.startBeat - gap) {
      previous.duration = Math.max(0.05, note.startBeat - previous.startBeat - gap);
    }
    result.push({ ...note });
  }
  return result.filter((note) => note.duration >= 0.05);
}

function toGenNotes(notes: TimedNote[], role: ComposerTrackId, channel: number, token: string): GenNote[] {
  return notes.map((note, index) => ({
    pitch: note.pitch,
    startBeat: note.startBeat,
    duration: note.duration,
    velocity: velocityFor(note.pitch, note.isDrum, role),
    channel,
    id: `${token}:${index}`,
  }));
}

function velocityFor(pitch: number, isDrum: boolean, role: ComposerTrackId): number {
  if (isDrum || role === 'drums') {
    return DRUM_VELOCITY[pitch] ?? ROLE_VELOCITY.drums;
  }
  return ROLE_VELOCITY[role];
}

function shiftPitch(pitch: number, copy: number, phrase: ComposerPhrase, role: ComposerTrackId): number {
  if (copy === 0 || role === 'drums') return pitch;
  const shift = phrase.variation?.octaveShift ?? 0;
  if (shift === 0) return pitch;
  return Math.max(0, Math.min(127, pitch + shift));
}

function applyCopyVariation(
  notes: GenNote[],
  copy: number,
  isLast: boolean,
  phrase: ComposerPhrase,
  cellBeats: number,
  offset: number,
): void {
  if (notes.length === 0) return;
  const copyEnd = offset + cellBeats;
  if (copy > 0 && phrase.variation?.mode === 'subtle') {
    const last = notes.reduce((best, note) => (note.startBeat >= best.startBeat ? note : best));
    const delayed = last.startBeat + 0.25;
    if (delayed + Math.min(last.duration, 0.05) <= copyEnd + EPS) {
      last.startBeat = delayed;
      const maxDur = copyEnd - last.startBeat;
      last.duration = Math.min(last.duration, Math.max(0.05, maxDur));
    }
  }
  if (!isLast) return;
  const ending = phrase.variation?.ending ?? 'none';
  if (ending === 'cadence') {
    const pitched = [...notes].reverse().find((note) => note.pitch > 0);
    if (pitched) {
      pitched.duration = Math.max(pitched.duration, copyEnd - pitched.startBeat);
    }
  }
  if (ending === 'rest') {
    const cutoff = copyEnd - 1;
    for (let i = notes.length - 1; i >= 0; i -= 1) {
      const note = notes[i];
      if (note && note.startBeat >= cutoff - EPS) {
        notes.splice(i, 1);
      }
    }
  }
}

export function lookupPhrase(
  score: import('./types').ComposerScore | undefined,
  sectionId: string,
  track: ComposerTrackId,
): ComposerPhrase | undefined {
  const section = score?.sections.find((entry) => entry.id === sectionId);
  return section?.tracks[track];
}

export function composerTrackForRole(role: string): ComposerTrackId | null {
  switch (role) {
    case 'melody':
      return 'melody';
    case 'harmony':
      return 'chords';
    case 'bass':
      return 'bass';
    case 'rhythm':
      return 'drums';
    default:
      return null;
  }
}
