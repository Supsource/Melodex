import { z } from 'zod';

import type { ComposerPhrase, ComposerScore, ComposerSectionMaterial } from './types';

const SECTION_NAMES = [
  'intro',
  'verse',
  'chorus',
  'bridge',
  'outro',
  'build',
  'break',
  'pre_chorus',
  'drop',
  'interlude',
] as const;

const variationSchema = z.object({
  mode: z.enum(['none', 'subtle']).optional(),
  ending: z.enum(['none', 'cadence', 'rest']).optional(),
  octaveShift: z.number().int().min(-24).max(24).optional(),
});

export const COMPOSER_PHRASE_SCHEMA = z.object({
  notation: z.string().min(1).max(2000),
  bars: z.number().int().min(1).max(8),
  repeat: z.union([z.literal('fill'), z.number().int().min(1).max(16)]).optional(),
  variation: variationSchema.optional(),
});

const tracksSchema = z.object({
  chords: COMPOSER_PHRASE_SCHEMA.optional(),
  bass: COMPOSER_PHRASE_SCHEMA.optional(),
  melody: COMPOSER_PHRASE_SCHEMA.optional(),
  drums: COMPOSER_PHRASE_SCHEMA.optional(),
});

export const COMPOSER_SECTION_MATERIAL_SCHEMA = z.object({
  id: z.string().min(1).max(64),
  name: z.enum(SECTION_NAMES),
  order: z.number().int().min(0).max(64),
  tracks: tracksSchema,
});

export const COMPOSER_SCORE_SCHEMA = z.object({
  version: z.literal(1),
  tempo: z.number().min(40).max(260),
  key: z.string().min(1).max(32),
  sections: z.array(COMPOSER_SECTION_MATERIAL_SCHEMA).min(1).max(12),
});

export const COMPOSITION_MODE_SCHEMA = z.enum(['algorithmic', 'llm_composed', 'hybrid']);

export function parseComposerPhrase(raw: unknown): ComposerPhrase | null {
  const parsed = COMPOSER_PHRASE_SCHEMA.safeParse(raw);
  return parsed.success ? (parsed.data as ComposerPhrase) : null;
}

export function parseComposerScore(raw: unknown): ComposerScore | null {
  const parsed = COMPOSER_SCORE_SCHEMA.safeParse(raw);
  return parsed.success ? (parsed.data as ComposerScore) : null;
}

export function parseComposerSectionMaterial(raw: unknown): ComposerSectionMaterial | null {
  const parsed = COMPOSER_SECTION_MATERIAL_SCHEMA.safeParse(raw);
  return parsed.success ? (parsed.data as ComposerSectionMaterial) : null;
}
