import { z } from 'zod';

import type { MusicalEditProposal } from './types';

const barRangeSchema = z.object({
  startBar: z.number().int().positive(),
  endBar: z.number().int().positive()
}).refine((range) => range.endBar > range.startBar, { message: 'endBar must be greater than startBar' });

const constraintTypeSchema = z.enum([
  'KEEP_TRACK',
  'KEEP_SECTION',
  'KEEP_NOTES',
  'KEEP_MELODY',
  'KEEP_BASS',
  'KEEP_HARMONY',
  'KEEP_RHYTHM',
  'KEEP_TEMPO',
  'KEEP_KEY',
  'KEEP_STRUCTURE',
  'ONLY_CHANGE_SECTION',
  'ONLY_CHANGE_BARS',
  'ONLY_CHANGE_TRACK',
  'ONLY_CHANGE_CLIPS'
]);

const constraintSchema = z.object({
  type: constraintTypeSchema,
  trackId: z.string().optional(),
  sectionId: z.string().optional(),
  sectionType: z.string().optional(),
  role: z.string().optional(),
  barRange: barRangeSchema.optional(),
  clipIds: z.array(z.string()).optional()
});

const scopeSchema = z.object({
  trackIds: z.array(z.string()).optional(),
  roles: z.array(z.string()).optional(),
  sectionIds: z.array(z.string()).optional(),
  sectionTypes: z.array(z.string()).optional(),
  barRange: barRangeSchema.optional()
});

const changeFields = {
  harmony: z.enum(['darker', 'brighter', 'tenser', 'simpler']).optional(),
  density: z.enum(['busier', 'sparser']).optional(),
  velocityDelta: z.number().optional(),
  semitones: z.number().int().optional(),
  instrumentId: z.string().optional(),
  gmProgram: z.number().int().optional(),
  trackType: z.string().optional(),
  trackName: z.string().optional(),
  trackId: z.string().optional(),
  clipId: z.string().optional(),
  tempo: z.number().optional(),
  key: z.string().optional(),
  sectionType: z.string().optional(),
  barRange: barRangeSchema.optional(),
  explanation: z.string().optional(),
  operationId: z.string().optional(),
  notes: z.array(z.object({
    id: z.string().optional(),
    pitch: z.number(),
    startTick: z.number(),
    durationTicks: z.number(),
    velocity: z.number(),
    channel: z.number().optional()
  })).optional(),
  noteIds: z.array(z.string()).optional(),
  durationScale: z.number().optional(),
  timingHumanizeTicks: z.number().optional(),
  patternType: z.enum(['arpeggiated', 'block', 'ostinato', 'rhythmic']).optional(),
  subdivision: z.enum(['quarter', '8th', '16th']).optional(),
  octave: z.number().int().optional(),
  harmonySource: z.literal('project').optional(),
  role: z.enum(['accompaniment', 'harmony', 'rhythm']).optional()
};

const generatePatternChangeSchema = z.object({
  kind: z.literal('generatePattern'),
  targetMode: z.enum(['create', 'reuse']).optional(),
  ...changeFields
});

const otherChangeSchema = z.object({
  kind: z.enum([
    'changeHarmony',
    'changeDensity',
    'changeVelocity',
    'transpose',
    'addCounterMelody',
    'modifyNotes',
    'addNotes',
    'removeNotes',
    'replaceNotes',
    'setInstrumentation',
    'addTrack',
    'removeTrack',
    'modifySection',
    'setTempo',
    'setKey',
    'humanizeTiming',
    'changeDuration',
    'resizeClip'
  ]),
  ...changeFields
});

const changeSchema = z.union([generatePatternChangeSchema, otherChangeSchema]);

export const MUSICAL_EDIT_PROPOSAL_SCHEMA = z.object({
  id: z.string().optional(),
  explanation: z.string().min(1),
  intent: z.string().min(1),
  scope: scopeSchema.default({}),
  constraints: z.array(constraintSchema).default([]),
  changes: z.array(changeSchema).min(0).max(12),
  needsClarification: z.boolean().optional(),
  clarificationQuestion: z.string().optional()
});

function coerceNotesField(value: unknown): unknown {
  if (Array.isArray(value) || value == null) {
    return value;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return Array.isArray(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function coercePlannerProposalInput(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const record = raw as Record<string, unknown>;
  let next: Record<string, unknown> = record;
  if (Array.isArray(record.constraints)) {
    const constraints = record.constraints.flatMap((entry) => {
      if (typeof entry === 'string') {
        const parsed = constraintTypeSchema.safeParse(entry);
        return parsed.success ? [{ type: parsed.data }] : [];
      }
      return [entry];
    });
    next = { ...next, constraints };
  }
  if (Array.isArray(record.changes)) {
    next = {
      ...next,
      changes: record.changes.map((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          return entry;
        }
        const change = entry as Record<string, unknown>;
        if (!('notes' in change)) {
          return change;
        }
        const notes = coerceNotesField(change.notes);
        if (notes === undefined) {
          const { notes: _dropped, ...rest } = change;
          return rest;
        }
        return { ...change, notes };
      })
    };
  }
  return next;
}

export function parseMusicalEditProposal(raw: unknown): MusicalEditProposal {
  return MUSICAL_EDIT_PROPOSAL_SCHEMA.parse(coercePlannerProposalInput(raw)) as MusicalEditProposal;
}

export function safeParseMusicalEditProposal(raw: unknown): {
  success: boolean;
  data?: MusicalEditProposal;
  error?: string;
} {
  const result = MUSICAL_EDIT_PROPOSAL_SCHEMA.safeParse(coercePlannerProposalInput(raw));
  if (!result.success) {
    return { success: false, error: result.error.message };
  }
  return { success: true, data: result.data as MusicalEditProposal };
}

function peekNonWs(source: string, from: number): { char: string; index: number } | null {
  let index = from;
  while (index < source.length && /\s/.test(source[index]!)) {
    index += 1;
  }
  if (index >= source.length) {
    return null;
  }
  return { char: source[index]!, index };
}

function isValueStart(char: string): boolean {
  return (
    char === '{'
    || char === '['
    || char === '"'
    || char === '-'
    || (char >= '0' && char <= '9')
    || char === 't'
    || char === 'f'
    || char === 'n'
  );
}

/** First `{` … matching `}`, ignoring braces inside strings. */
export function sliceBalancedJsonObject(source: string): string | null {
  const start = source.indexOf('{');
  if (start < 0) {
    return null;
  }
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index]!;
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(start, index + 1);
      }
    }
  }
  return null;
}

function mapOutsideStrings(source: string, visit: (char: string, index: number, inString: boolean) => string | null): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    const replacement = visit(char, index, false);
    if (replacement === null) {
      continue;
    }
    out += replacement;
  }
  return out;
}

function stripZeroWidth(source: string): string {
  return source.replace(/[\u200B-\u200D\uFEFF]/g, '');
}

function stripBlockCommentsOutsideStrings(source: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        index += 1;
      }
      index += 1;
      continue;
    }
    out += char;
  }
  return out;
}

function replaceBareUndefined(source: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (source.startsWith('undefined', index)) {
      out += 'null';
      index += 'undefined'.length - 1;
      continue;
    }
    out += char;
  }
  return out;
}

function quoteUnquotedKeys(source: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      const start = index;
      let end = index + 1;
      while (end < source.length && /[A-Za-z0-9_]/.test(source[end]!)) {
        end += 1;
      }
      const ident = source.slice(start, end);
      const next = peekNonWs(source, end);
      if (next?.char === ':' && ident !== 'true' && ident !== 'false' && ident !== 'null') {
        out += `"${ident}"`;
        index = end - 1;
        continue;
      }
    }
    out += char;
  }
  return out;
}

function collapseDuplicateCommas(source: string): string {
  return mapOutsideStrings(source, (char, index) => {
    if (char !== ',') {
      return char;
    }
    const next = peekNonWs(source, index + 1);
    if (next?.char === ',') {
      return null;
    }
    return char;
  });
}

function stripLineCommentsOutsideStrings(source: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === '/' && source[index + 1] === '/') {
      while (index < source.length && source[index] !== '\n') {
        index += 1;
      }
      if (index < source.length) {
        out += source[index];
      }
      continue;
    }
    out += char;
  }
  return out;
}

function stripTrailingCommas(source: string): string {
  return mapOutsideStrings(source, (char, index) => {
    if (char !== ',') {
      return char;
    }
    const next = peekNonWs(source, index + 1);
    if (next && (next.char === '}' || next.char === ']')) {
      return null;
    }
    return char;
  });
}

function insertMissingCommas(source: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  const maybeCommaAfter = (from: number) => {
    const next = peekNonWs(source, from);
    if (next && isValueStart(next.char)) {
      out += ',';
    }
  };
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (inString) {
      out += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
        maybeCommaAfter(index + 1);
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === '}' || char === ']') {
      out += char;
      maybeCommaAfter(index + 1);
      continue;
    }
    if (char === '-' || (char >= '0' && char <= '9')) {
      const start = index;
      if (char === '-') {
        index += 1;
      }
      while (index < source.length && /[0-9.eE+-]/.test(source[index]!)) {
        index += 1;
      }
      out += source.slice(start, index);
      index -= 1;
      maybeCommaAfter(index + 1);
      continue;
    }
    if (char === 't' || char === 'f' || char === 'n') {
      const literals = ['true', 'false', 'null'] as const;
      const match = literals.find((literal) => source.startsWith(literal, index));
      if (match) {
        out += match;
        index += match.length - 1;
        maybeCommaAfter(index + 1);
        continue;
      }
    }
    out += char;
  }
  return out;
}

/** Repair common LLM JSON mistakes (missing commas, trailing commas, comments). */
export function repairPlannerJson(source: string): string {
  const normalized = stripZeroWidth(
    source.replace(/\u201c|\u201d/g, '"').replace(/\u2018|\u2019/g, "'")
  );
  const cleaned = quoteUnquotedKeys(
    replaceBareUndefined(
      stripLineCommentsOutsideStrings(stripBlockCommentsOutsideStrings(normalized))
    )
  );
  return collapseDuplicateCommas(
    stripTrailingCommas(insertMissingCommas(stripTrailingCommas(cleaned)))
  );
}

function parseJsonObject(slice: string): unknown {
  try {
    return JSON.parse(slice) as unknown;
  } catch (firstError) {
    try {
      return JSON.parse(repairPlannerJson(slice)) as unknown;
    } catch {
      throw firstError;
    }
  }
}

/** Extract the first JSON object from a model string. Provider-agnostic. */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced?.[1]?.trim() ?? trimmed;
  const balanced = sliceBalancedJsonObject(body);
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  const fallback = start >= 0 && end > start ? body.slice(start, end + 1) : null;
  const slice = balanced ?? fallback;
  if (!slice) {
    throw new Error('Planner response did not contain a JSON object.');
  }
  return parseJsonObject(slice);
}
