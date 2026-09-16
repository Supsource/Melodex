import { matchDrumToken } from './drums';
import { parseNoteToken } from './pitch';
import type { ComposerTrackId } from './types';

export type PitchRef =
  | { kind: 'note'; token: string; midi: number }
  | { kind: 'drum'; token: string; midi: number };

export type ParsedEvent =
  | { kind: 'rest'; duration?: number }
  | { kind: 'hit'; pitch: PitchRef; duration?: number; repeat: number }
  | { kind: 'chord'; pitches: PitchRef[]; duration?: number }
  | { kind: 'group'; events: ParsedEvent[]; duration?: number };

export interface ParseIssue {
  code: string;
  message: string;
}

export interface ParseResult {
  events: ParsedEvent[];
  issues: ParseIssue[];
  valid: boolean;
  explicit: boolean;
}

const FORBIDDEN = /note\s*\(|\.lpf|eval\s*\(|https?:\/\/|`|\$:|function\s*\(/i;

export function parsePhrase(notation: string): ParseResult {
  const issues: ParseIssue[] = [];
  if (!notation || !notation.trim()) {
    return invalid(issues, 'empty_notation', 'notation is empty');
  }
  if (notation.length > 2000) {
    return invalid(issues, 'notation_too_long', 'notation exceeds 2000 characters');
  }
  if (FORBIDDEN.test(notation)) {
    return invalid(issues, 'forbidden_syntax', 'notation must be MPN tokens, not code or Strudel');
  }

  const parser = new Parser(notation, issues);
  const events = parser.parseSequence();
  parser.skipWs();
  if (parser.index < parser.input.length && issues.length === 0) {
    issues.push({
      code: 'trailing_input',
      message: `unexpected input at ${parser.index}: "${notation.slice(parser.index, parser.index + 12)}"`,
    });
  }
  if (events.length === 0 && issues.length === 0) {
    issues.push({ code: 'empty_notation', message: 'notation has no events' });
  }
  const explicit = hasExplicitDuration(events);
  return {
    events,
    issues,
    valid: issues.length === 0,
    explicit,
  };
}

function invalid(issues: ParseIssue[], code: string, message: string): ParseResult {
  issues.push({ code, message });
  return { events: [], issues, valid: false, explicit: false };
}

function hasExplicitDuration(events: ParsedEvent[]): boolean {
  for (const event of events) {
    if (event.kind === 'group') {
      if (event.duration !== undefined || hasExplicitDuration(event.events)) return true;
    } else if (event.duration !== undefined) {
      return true;
    }
  }
  return false;
}

class Parser {
  readonly input: string;
  index = 0;
  constructor(
    input: string,
    readonly issues: ParseIssue[],
  ) {
    this.input = input;
  }

  skipWs(): void {
    while (this.index < this.input.length && /\s/.test(this.input[this.index] ?? '')) {
      this.index += 1;
    }
  }

  parseSequence(stopOnClose = false): ParsedEvent[] {
    const events: ParsedEvent[] = [];
    this.skipWs();
    while (this.index < this.input.length) {
      const ch = this.input[this.index];
      if (stopOnClose && ch === ']') break;
      const event = this.parseEvent();
      if (!event) break;
      events.push(event);
      this.skipWs();
    }
    return events;
  }

  parseEvent(): ParsedEvent | null {
    this.skipWs();
    const ch = this.input[this.index];
    if (ch === undefined) return null;
    if (ch === ']') return null;
    if (ch === '~') {
      this.index += 1;
      const duration = this.parseDuration();
      return duration === undefined ? { kind: 'rest' } : { kind: 'rest', duration };
    }
    if (ch === '[') {
      return this.parseBracketed();
    }
    const pitch = this.parsePitch();
    if (!pitch) {
      this.issues.push({
        code: 'unknown_token',
        message: `unknown token at ${this.index}: "${this.input.slice(this.index, this.index + 8)}"`,
      });
      this.index = this.input.length;
      return null;
    }
    const duration = this.parseDuration();
    const repeat = this.parseStarRepeat();
    const hit: ParsedEvent = { kind: 'hit', pitch, repeat };
    if (duration !== undefined) hit.duration = duration;
    return hit;
  }

  parseBracketed(): ParsedEvent | null {
    const start = this.index;
    this.index += 1;
    const chord = this.tryChord();
    if (chord) return chord;
    this.index = start + 1;
    const events = this.parseSequence(true);
    this.skipWs();
    if (this.input[this.index] !== ']') {
      this.issues.push({ code: 'unbalanced_brackets', message: 'missing closing ]' });
      return { kind: 'group', events };
    }
    this.index += 1;
    const duration = this.parseDuration();
    const group: ParsedEvent = { kind: 'group', events };
    if (duration !== undefined) group.duration = duration;
    return group;
  }

  tryChord(): ParsedEvent | null {
    const saved = this.index;
    const pitches: PitchRef[] = [];
    const first = this.parsePitch();
    if (!first) {
      this.index = saved;
      return null;
    }
    pitches.push(first);
    this.skipWs();
    if (this.input[this.index] !== ',') {
      this.index = saved;
      return null;
    }
    while (this.input[this.index] === ',') {
      this.index += 1;
      this.skipWs();
      const pitch = this.parsePitch();
      if (!pitch) {
        this.index = saved;
        return null;
      }
      pitches.push(pitch);
      this.skipWs();
    }
    if (this.input[this.index] !== ']') {
      this.index = saved;
      return null;
    }
    this.index += 1;
    const duration = this.parseDuration();
    const chord: ParsedEvent = { kind: 'chord', pitches };
    if (duration !== undefined) chord.duration = duration;
    return chord;
  }

  parsePitch(): PitchRef | null {
    this.skipWs();
    const drum = matchDrumToken(this.input, this.index);
    if (drum) {
      this.index += drum.length;
      return { kind: 'drum', token: drum.name, midi: drum.midi };
    }
    const slice = this.input.slice(this.index);
    const match = /^[a-gA-G][#b]?[0-8]/.exec(slice);
    if (!match) return null;
    const token = match[0];
    const midi = parseNoteToken(token);
    if (midi === null) return null;
    this.index += token.length;
    return { kind: 'note', token, midi };
  }

  parseDuration(): number | undefined {
    if (this.input[this.index] !== ':') return undefined;
    this.index += 1;
    const slice = this.input.slice(this.index);
    const match = /^\d+(\.\d+)?/.exec(slice);
    if (!match) {
      this.issues.push({ code: 'invalid_duration', message: 'expected a number after :' });
      return undefined;
    }
    const value = Number(match[0]);
    this.index += match[0].length;
    if (!Number.isFinite(value) || value <= 0 || value > 32) {
      this.issues.push({ code: 'invalid_duration', message: `duration ${value} is out of range` });
      return undefined;
    }
    return value;
  }

  parseStarRepeat(): number {
    if (this.input[this.index] !== '*') return 1;
    this.index += 1;
    const slice = this.input.slice(this.index);
    const match = /^\d+/.exec(slice);
    if (!match) {
      this.issues.push({ code: 'invalid_repeat', message: 'expected an integer after *' });
      return 1;
    }
    const value = Number(match[0]);
    this.index += match[0].length;
    if (!Number.isInteger(value) || value < 2 || value > 16) {
      this.issues.push({ code: 'invalid_repeat', message: `repeat *${value} must be 2–16` });
      return 1;
    }
    return value;
  }
}

export function stampParseIssues(
  issues: ParseIssue[],
  sectionId: string,
  track: ComposerTrackId,
): import('./types').ComposerIssue[] {
  return issues.map((issue) => ({
    sectionId,
    track,
    code: issue.code,
    message: issue.message,
    severity: 'syntax' as const,
  }));
}
