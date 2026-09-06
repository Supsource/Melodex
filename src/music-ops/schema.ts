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
  'ONLY_CHANGE_TRACK'
]);

const constraintSchema = z.object({
  type: constraintTypeSchema,
  trackId: z.string().optional(),
  sectionId: z.string().optional(),
  sectionType: z.string().optional(),
  role: z.string().optional(),
  barRange: barRangeSchema.optional()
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
  tempo: z.number().optional(),
  key: z.string().optional(),
  sectionType: z.string().optional(),
  barRange: barRangeSchema.optional(),
  explanation: z.string().optional(),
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
    'replaceNotes',
    'setInstrumentation',
    'addTrack',
    'removeTrack',
    'modifySection',
    'setTempo',
    'setKey'
  ]),
  ...changeFields
});

const changeSchema = z.union([generatePatternChangeSchema, otherChangeSchema]);

export const MUSICAL_EDIT_PROPOSAL_SCHEMA = z.object({
  explanation: z.string().min(1),
  intent: z.string().min(1),
  scope: scopeSchema.default({}),
  constraints: z.array(constraintSchema).default([]),
  changes: z.array(changeSchema).min(0).max(12)
});

export function parseMusicalEditProposal(raw: unknown): MusicalEditProposal {
  return MUSICAL_EDIT_PROPOSAL_SCHEMA.parse(raw) as MusicalEditProposal;
}

export function safeParseMusicalEditProposal(raw: unknown): {
  success: boolean;
  data?: MusicalEditProposal;
  error?: string;
} {
  const result = MUSICAL_EDIT_PROPOSAL_SCHEMA.safeParse(raw);
  if (!result.success) {
    return { success: false, error: result.error.message };
  }
  return { success: true, data: result.data as MusicalEditProposal };
}

/** Extract the first JSON object from a model string. Provider-agnostic. */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced?.[1]?.trim() ?? trimmed;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('Planner response did not contain a JSON object.');
  }
  return JSON.parse(body.slice(start, end + 1)) as unknown;
}
