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

/** Merges `expressive` + harmony `voicingMotion` into a single metadata payload for the MIDI engine. */
export function buildMusicalIntentFromPlan(plan: MusicPlan): MusicalIntent | undefined {
  const ex = plan.expressive;
  const voicingMotion = plan.harmony.voicingMotion;
  if (!ex && voicingMotion === undefined) {
    return undefined;
  }
  const out: MusicalIntent = {};
  if (ex?.melodicContour !== undefined) out.melodicContour = ex.melodicContour;
  if (ex?.melodicRole !== undefined) out.melodicRole = ex.melodicRole;
  if (ex?.chordToneBias !== undefined) out.chordToneBias = ex.chordToneBias;
  if (ex?.phraseLengthBars !== undefined) out.phraseLengthBars = ex.phraseLengthBars;
  if (ex?.repetitionVsVariation !== undefined) out.repetitionVsVariation = ex.repetitionVsVariation;
  if (ex?.dynamicArc !== undefined) out.dynamicArc = ex.dynamicArc;
  if (voicingMotion !== undefined) {
    out.voicingMotion = voicingMotion;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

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

/** 4/4: bars ≈ minutes × BPM ÷ 4 (one bar = four quarter-note beats). */
export function barsForDurationMinutesFourFour(bpm: number, minutes: number): number {
  const safeMinutes = Math.min(45, Math.max(1 / 60, minutes));
  const safeBpm = Math.min(260, Math.max(40, bpm));
  return Math.max(16, Math.round((safeMinutes * safeBpm) / 4));
}

export function structureBarSum(structure: MusicPlan['structure']): number {
  return structure.reduce((sum, entry) => sum + Math.max(1, Math.round(entry.bars)), 0);
}

/** Grow or shrink section bar counts proportionally toward targetTotal (fixes short “snippet” layouts). */
export function scaleStructureToTargetBars(
  structure: MusicPlan['structure'],
  targetTotal: number
): MusicPlan['structure'] {
  if (structure.length === 0 || targetTotal <= 0) return structure;

  let working = structure.map((e) => ({
    ...e,
    bars: Math.max(1, Math.round(Number(e.bars)))
  }));

  let total = working.reduce((a, e) => a + e.bars, 0);
  if (total <= 0) return working;

  if (total !== targetTotal) {
    const factor = targetTotal / total;
    working = working.map((e) => ({
      ...e,
      bars: Math.max(2, Math.round(e.bars * factor))
    }));
    total = working.reduce((a, e) => a + e.bars, 0);
  }

  let guard = 0;
  while (total !== targetTotal && guard++ < 1024) {
    const delta = targetTotal - total;
    if (delta > 0) {
      const idx = working.reduce((bestI, e, i, arr) => {
        const best = arr[bestI];
        if (!best) return i;
        return e.bars >= best.bars ? i : bestI;
      }, 0);
      const bump = working[idx];
      if (!bump) break;
      working[idx] = { ...bump, bars: bump.bars + 1 };
      total += 1;
    } else {
      const candidates = working
        .map((e, i) => ({ i, b: e.bars }))
        .filter((x) => x.b > 2)
        .sort((a, b) => a.b - b.b);
      const smallest = candidates[0];
      if (!smallest) break;
      const trim = working[smallest.i];
      if (!trim || trim.bars <= 2) break;
      working[smallest.i] = { ...trim, bars: trim.bars - 1 };
      total -= 1;
    }
  }

  return working;
}

function normalizeGenreToken(raw: string): MusicStyle {
  const lowered = raw.toLowerCase().trim();
  if (lowered.includes('bollywood') || lowered.includes('desi') || lowered.includes('indian')) return 'bollywood';
  if (lowered.includes('edm') || lowered.includes('house') || lowered.includes('trance')) return 'edm';
  if (lowered.includes('jazz')) return 'jazz';
  if (lowered.includes('rock')) return 'rock';
  if (lowered.includes('ambient')) return 'ambient';
  if (lowered.includes('world')) return 'world';
  if (lowered.includes('cinematic')) return 'cinematic';
  if (lowered.includes('hip') || lowered.includes('trap') || lowered.includes('boom')) return 'hiphop';
  return 'lofi';
}

function behaviorHints(behavior?: string): Record<string, number> | undefined {
  if (!behavior) return undefined;
  const b = behavior.toLowerCase();
  if (/\bminimal|sparse|thin|bare\b/.test(b)) {
    return { intensity: 0.28, noteDensity: 0.22, drumComplexity: 0.12 };
  }
  if (/\bempty|silent\b/.test(b)) {
    return { intensity: 0.12, noteDensity: 0.1, drumComplexity: 0.05 };
  }
  if (/\bfull|max|thick|dense|lush\b/.test(b)) {
    return { intensity: 0.94, noteDensity: 0.88, drumComplexity: 0.9 };
  }
  if (/\bgroove|bounce|swing\b/.test(b)) {
    return { intensity: 0.72, noteDensity: 0.62, drumComplexity: 0.68 };
  }
  return undefined;
}

function structureToArrangement(structure: MusicPlan['structure']): Section[] {
  let startBar = 1;
  return structure.map((entry, index) => {
    const length = Math.max(1, Math.round(entry.bars));
    const row: Section = {
      id: `ai-${entry.section}-${index}`,
      type: entry.section,
      startBar,
      length
    };
    startBar += length;
    return row;
  });
}

function buildSectionsRecipe(structure: MusicPlan['structure']): Record<string, JsonValue> {
  const out: Record<string, JsonValue> = {};
  for (const entry of structure) {
    const hints = behaviorHints(entry.behavior);
    if (!hints) continue;
    const prev =
      typeof out[entry.section] === 'object' && out[entry.section] !== null
        ? (out[entry.section] as Record<string, number>)
        : {};
    out[entry.section] = { ...prev, ...hints } as JsonValue;
  }
  return out;
}

function foldTrackDescriptors(plan: MusicPlan): {
  bassStyle?: string;
  chordStyle?: string;
  melodyIdea?: string;
  drumDensity?: number;
  drumPatternLabel?: string;
} {
  const out: {
    bassStyle?: string;
    chordStyle?: string;
    melodyIdea?: string;
    drumDensity?: number;
    drumPatternLabel?: string;
  } = {};

  for (const t of plan.tracks) {
    if (t.type === 'drums') {
      if (t.density !== undefined) {
        out.drumDensity = t.density;
      }
      if (t.pattern) {
        out.drumPatternLabel = t.pattern;
      }
    }
    if (t.type === 'bass') {
      const parts = [t.style, t.sync ? `locked to ${t.sync}` : undefined].filter(Boolean);
      if (parts.length > 0) {
        out.bassStyle = parts.join(' · ');
      }
    }
    if (t.type === 'chords' && t.voicing) {
      out.chordStyle = t.voicing;
    }
    if (t.type === 'melody') {
      const parts = [t.presence, t.target ? `landing: ${t.target}` : undefined].filter(Boolean);
      if (parts.length > 0) {
        out.melodyIdea = parts.join(' · ');
      }
    }
  }
  return out;
}

export function buildThinkingSummary(plan: MusicPlan): string {
  const prog = plan.harmony.progression.join(' → ');
  const roles = plan.tracks.map((t) => t.type).join(', ');
  const bars = structureBarSum(plan.structure);
  const lengthHint =
    plan.durationMinutes !== undefined
      ? ` Target ~${plan.durationMinutes} min → ${bars} bars (4/4).`
      : ` ${bars} bars (4/4).`;
  const intent = buildMusicalIntentFromPlan(plan);
  const intentHint = intent
    ? ` Expressive: ${[
        intent.melodicContour && `contour=${intent.melodicContour}`,
        intent.melodicRole && `role=${intent.melodicRole}`,
        intent.chordToneBias !== undefined && `chordToneBias=${intent.chordToneBias}`,
        intent.voicingMotion && `voicing=${intent.voicingMotion}`,
        intent.dynamicArc && `dynamics=${intent.dynamicArc}`
      ]
        .filter(Boolean)
        .join(', ')}.`
    : '';
  return `${plan.genre} at ${plan.tempo} BPM, ${plan.key}. ${prog}. Tracks: ${roles}. Harmony rhythm: ${plan.harmony.rhythmPattern}.${lengthHint}${intentHint ? ` ${intentHint}` : ''}`;
}

function clampNum(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function wantsSongLikeProduction(plan: MusicPlan, prompt = ''): boolean {
  const blob = `${prompt} ${plan.genre} ${plan.mood} ${plan.tracks.map((track) => `${track.type} ${track.instrumentHint ?? ''}`).join(' ')}`.toLowerCase();
  if (/\b(minimal|simple|basic|sketch|just|only|solo|no melody|without melody|no lead|without lead)\b/.test(blob)) {
    return false;
  }
  if (/\b(song|track|full|great|finished|complete|professional|polished|radio|suno|anthem|emotional|epic|cinematic|rich|lush)\b/.test(blob)) {
    return true;
  }
  const genre = normalizeGenreToken(plan.genre);
  return genre !== 'lofi' && genre !== 'ambient' && plan.tracks.length <= 3;
}

function trackOfType(plan: MusicPlan, type: MusicPlanTrack['type']): boolean {
  return plan.tracks.some((track) => track.type === type);
}

function defaultPadForGenre(genre: MusicStyle): MusicPlanTrack {
  if (genre === 'rock') {
    return { type: 'pads', instrumentHint: 'pad_warm', density: 0.36 };
  }
  if (genre === 'cinematic') {
    return { type: 'pads', instrumentHint: 'atmosPad', density: 0.5 };
  }
  if (genre === 'edm') {
    return { type: 'pads', instrumentHint: 'sidechainPad', density: 0.55 };
  }
  return { type: 'pads', instrumentHint: 'warmPad', density: 0.42 };
}

function defaultMelodyForGenre(genre: MusicStyle, mood: MusicPlan['mood']): MusicPlanTrack {
  if (genre === 'rock') {
    return {
      type: 'melody',
      presence: mood === 'emotional' ? 'anthemic emotional guitar hook in chorus' : 'instrumental chorus hook',
      target: 'minor pentatonic chord tones',
      instrumentHint: 'guitar_chorus',
    };
  }
  if (genre === 'cinematic') {
    return { type: 'melody', presence: 'soaring instrumental hook in chorus', target: 'chord tones', instrumentHint: 'softLead' };
  }
  if (genre === 'edm') {
    return { type: 'melody', presence: 'chorus synth hook', target: 'chord tones', instrumentHint: 'supersawLead' };
  }
  return { type: 'melody', presence: 'memorable instrumental hook in chorus', target: 'chord tones', instrumentHint: 'softLead' };
}

function enrichSparseSongPlan(plan: MusicPlan, genre: MusicStyle, prompt = ''): MusicPlan {
  if (!wantsSongLikeProduction(plan, prompt)) {
    return plan;
  }

  const tracks = [...plan.tracks];
  if (!trackOfType({ ...plan, tracks }, 'pads')) {
    tracks.push(defaultPadForGenre(genre));
  }
  if (!trackOfType({ ...plan, tracks }, 'melody') && genre !== 'lofi' && genre !== 'ambient' && plan.mood !== 'chill') {
    tracks.push(defaultMelodyForGenre(genre, plan.mood));
  }

  const expressive = plan.expressive ?? {};
  return {
    ...plan,
    tracks,
    harmony: {
      ...plan.harmony,
      voicingMotion: plan.harmony.voicingMotion ?? (genre === 'rock' ? 'open' : 'smooth'),
    },
    expressive: {
      ...expressive,
      melodicContour: expressive.melodicContour ?? 'arch',
      melodicRole: expressive.melodicRole ?? 'hook',
      chordToneBias: expressive.chordToneBias ?? 0.76,
      phraseLengthBars: expressive.phraseLengthBars ?? 4,
      repetitionVsVariation: expressive.repetitionVsVariation ?? 0.68,
      dynamicArc: expressive.dynamicArc ?? 'lift_to_chorus',
    },
  };
}

/**
 * Validates `musicPlan` on each create_song action and merges into parameters used downstream.
 */
export function validateAndExpandMusicPlansActions(actions: MusicAction[], prompt = ''): void {
  for (let index = 0; index < actions.length; index += 1) {
    const prevAction = actions[index];

    if (!prevAction || prevAction.type !== 'create_song') {
      continue;
    }

    const nestedPlanUnknown = prevAction.parameters.musicPlan;

    if (nestedPlanUnknown === undefined || nestedPlanUnknown === null || typeof nestedPlanUnknown !== 'object') {
      throw new Error(
        'create_song must include parameters.musicPlan: { tempo, key, genre, mood, structure[], harmony { progression[], rhythmPattern }, tracks[] } from the AI.'
      );
    }

    const parsedPlan = MUSIC_PLAN_SCHEMA.parse(nestedPlanUnknown);

    const genre = normalizeGenreToken(parsedPlan.genre);
    const musicPlan = enrichSparseSongPlan(parsedPlan, genre, prompt);

    const durationTargetBars =
      musicPlan.durationMinutes !== undefined
        ? barsForDurationMinutesFourFour(musicPlan.tempo, musicPlan.durationMinutes)
        : null;

    let structure = musicPlan.structure;
    if (durationTargetBars !== null) {
      structure = scaleStructureToTargetBars(structure, durationTargetBars);
    }

    const expandedPlan: MusicPlan = { ...musicPlan, structure };
    const arrangementRows = structureToArrangement(structure);

    let totalBars = 0;
    for (const entry of structure) {
      totalBars += Math.max(1, Math.round(entry.bars));
    }

    const folded = foldTrackDescriptors(expandedPlan);
    const sectionRecipe = buildSectionsRecipe(structure);
    const musicalIntent = buildMusicalIntentFromPlan(expandedPlan);

    const orchestrationSeed =
      (typeof prevAction.parameters.orchestrationSeed === 'string' && prevAction.parameters.orchestrationSeed)
      || `${genre}:${musicPlan.tempo}:${musicPlan.key}:${musicPlan.tracks.map((t) => `${t.type}:${t.instrumentHint ?? ''}`).join('|')}:${crypto.randomUUID()}`;
    const promptHint = [
      prompt,
      typeof prevAction.parameters.prompt === 'string' ? prevAction.parameters.prompt : '',
      typeof prevAction.parameters.thinkingSummary === 'string' ? prevAction.parameters.thinkingSummary : '',
    ].filter(Boolean).join(' ');
    const orchestrationPlan = buildOrchestrationDecision(
      {
        genre,
        mood: musicPlan.mood,
        tempo: musicPlan.tempo,
        key: musicPlan.key,
        ...(promptHint ? { prompt: promptHint } : {}),
        structure: structure.map((entry) => ({
          section: entry.section,
          bars: entry.bars,
          ...(entry.behavior ? { behavior: entry.behavior } : {}),
        })),
        tracks: musicPlan.tracks.map((track) => {
          const mapped: { type: string; instrumentHint?: string; density?: number; activeIn?: string[] } = { type: track.type };
          if (track.instrumentHint) mapped.instrumentHint = track.instrumentHint;
          if ('density' in track && typeof track.density === 'number') mapped.density = track.density;
          if ('activeIn' in track && Array.isArray(track.activeIn) && track.activeIn.length > 0) {
            mapped.activeIn = [...track.activeIn];
          }
          return mapped;
        }),
      },
      orchestrationSeed,
    );
    const explicitOrchestration = toExplicitOrchestration(orchestrationPlan);

    const nextParams: Record<string, JsonValue> = {
      ...prevAction.parameters,
      musicPlan: expandedPlan as unknown as JsonValue,
      bpm: musicPlan.tempo,
      key: musicPlan.key.trim(),
      genre,
      mood: musicPlan.mood,
      lengthBars: Math.max(16, totalBars),
      progression: [...musicPlan.harmony.progression],
      chordProgression: [...musicPlan.harmony.progression],
      arrangement: arrangementRows as unknown as JsonValue,
      harmonyRhythmPattern: musicPlan.harmony.rhythmPattern,
      useAiMusicPlan: true,
      thinkingSummary: buildThinkingSummary(expandedPlan),
      orchestrationSeed,
      orchestrationPlan: orchestrationPlan as unknown as JsonValue,
      explicitOrchestration: explicitOrchestration as unknown as JsonValue,
      ...(Object.keys(sectionRecipe).length > 0 ? { sections: sectionRecipe as JsonValue } : {}),
      ...(musicalIntent ? { musicalIntent: musicalIntent as unknown as JsonValue } : {})
    };

    if (folded.bassStyle) nextParams.bassStyle = folded.bassStyle;
    if (folded.chordStyle) nextParams.chordStyle = folded.chordStyle;
    if (folded.melodyIdea) nextParams.melodyIdea = folded.melodyIdea;
    if (typeof folded.drumDensity === 'number') {
      nextParams.drumComplexity = folded.drumDensity;
      nextParams.noteDensity = clampNum(folded.drumDensity * 1.05, 0.15, 1);
    }
    if (folded.drumPatternLabel) {
      nextParams.drumPatternIntent = folded.drumPatternLabel;
    }

    const nextAction: MusicAction = {
      ...prevAction,
      type: 'create_song',
      parameters: nextParams
    };

    actions[index] = nextAction;
  }
}
