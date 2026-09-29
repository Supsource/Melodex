/**
 * Strict music plan from LLM → create_song.parameters (no silent defaults).
 */

import { z } from 'zod';

import type { JsonValue, MusicAction, MusicStyle, MusicalIntent, Section } from '../common/types';
import {
  buildOrchestrationDecision,
  toExplicitOrchestration,
} from '../music/orchestrationDecision';

const SECTION_IDS = ['intro', 'verse', 'chorus', 'bridge', 'outro', 'build', 'break'] as const;
const sectionEnum = z.enum(SECTION_IDS);

const structureEntrySchema = z.object({
  section: sectionEnum,
  bars: z.number().positive().max(512),
  behavior: z.string().min(1).optional()
});

const harmonySchema = z.object({
  progression: z.array(z.string().min(1)).min(1),
  rhythmPattern: z.string().min(1),
  /** Biases chord voicing: smooth voice-leading, wide spread, or tight clusters. */
  voicingMotion: z.enum(['smooth', 'open', 'cluster']).optional()
});

const expressiveSchema = z.object({
  melodicContour: z.enum(['ascending', 'descending', 'arch', 'wave']).optional(),
  melodicRole: z.enum(['hook', 'answer', 'counter', 'ambient']).optional(),
  chordToneBias: z.number().min(0).max(1).optional(),
  phraseLengthBars: z.union([z.literal(2), z.literal(4)]).optional(),
  repetitionVsVariation: z.number().min(0).max(1).optional(),
  dynamicArc: z.enum(['lift_to_chorus', 'flat', 'crescendo']).optional()
});

const activeInSchema = z.array(sectionEnum).min(1).optional();

const drumTrackSchema = z.object({
  type: z.literal('drums'),
  pattern: z.string().min(1).optional(),
  density: z.number().min(0).max(1).optional(),
  instrumentHint: z.string().min(1).optional(),
  activeIn: activeInSchema
});

const bassTrackSchema = z.object({
  type: z.literal('bass'),
  style: z.string().min(1).optional(),
  sync: z.string().min(1).optional(),
  instrumentHint: z.string().min(1).optional(),
  activeIn: activeInSchema
});

const chordsTrackSchema = z.object({
  type: z.literal('chords'),
  voicing: z.string().min(1).optional(),
  instrumentHint: z.string().min(1).optional(),
  activeIn: activeInSchema
});

const padsTrackSchema = z.object({
  type: z.literal('pads'),
  instrumentHint: z.string().min(1).optional(),
  density: z.number().min(0).max(1).optional(),
  activeIn: activeInSchema
});

const melodyTrackSchema = z.object({
  type: z.literal('melody'),
  presence: z.string().min(1).optional(),
  target: z.string().min(1).optional(),
  instrumentHint: z.string().min(1).optional(),
  activeIn: activeInSchema
});

const musicPlanTrackSchema = z.discriminatedUnion('type', [
  drumTrackSchema,
  bassTrackSchema,
  chordsTrackSchema,
  padsTrackSchema,
  melodyTrackSchema
]);

export const MUSIC_PLAN_SCHEMA = z.object({
  tempo: z.number().min(40).max(260),
  key: z.string().min(2),
  genre: z.string().min(2),
  mood: z.enum(['chill', 'focused', 'emotional', 'energetic']),
  /** When set, structure bar counts are scaled toward this length (typical full track ≈ 3–4). */
  durationMinutes: z.number().positive().max(45).optional(),
  structure: z.array(structureEntrySchema).min(1),
  harmony: harmonySchema,
  tracks: z.array(musicPlanTrackSchema).min(1),
  expressive: expressiveSchema.optional()
});

export type MusicPlan = z.infer<typeof MUSIC_PLAN_SCHEMA>;
type MusicPlanTrack = MusicPlan['tracks'][number];


/** Best-effort parse for metadata / IPC (does not throw). */
export function parseMusicalIntentFromUnknown(raw: unknown): MusicalIntent | undefined {
  if (!raw || typeof raw !== 'object' || raw === null) {
    return undefined;
  }
  const o = raw as Record<string, unknown>;
  const out: MusicalIntent = {};
  const contour = o.melodicContour;
  if (contour === 'ascending' || contour === 'descending' || contour === 'arch' || contour === 'wave') {
    out.melodicContour = contour;
  }
  const role = o.melodicRole;
  if (role === 'hook' || role === 'answer' || role === 'counter' || role === 'ambient') {
    out.melodicRole = role;
  }
  if (typeof o.chordToneBias === 'number' && Number.isFinite(o.chordToneBias)) {
    out.chordToneBias = Math.min(1, Math.max(0, o.chordToneBias));
  }
  if (o.phraseLengthBars === 2 || o.phraseLengthBars === 4) {
    out.phraseLengthBars = o.phraseLengthBars;
  }
  if (typeof o.repetitionVsVariation === 'number' && Number.isFinite(o.repetitionVsVariation)) {
    out.repetitionVsVariation = Math.min(1, Math.max(0, o.repetitionVsVariation));
  }
  const arc = o.dynamicArc;
  if (arc === 'lift_to_chorus' || arc === 'flat' || arc === 'crescendo') {
    out.dynamicArc = arc;
  }
  const vm = o.voicingMotion;
  if (vm === 'smooth' || vm === 'open' || vm === 'cluster') {
    out.voicingMotion = vm;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
















