import type { JsonValue, MusicAction } from '../../../common/types';
import {
  buildOrchestrationDecision,
  parseOrchestrationDecision,
  toProductionPlanTracks,
} from '../../../music/orchestrationDecision';
import { PRODUCTION_PLAN_SCHEMA_VERSION } from '../schema/version';
import type {
  ProductionPlan,
  ProductionPlanExpressive,
  ProductionPlanPlannerMeta,
  ProductionPlanSectionKind,
  ProductionPlanTrack,
} from '../types/plan';

function mergePlanTrackFields(
  decided: ReturnType<typeof toProductionPlanTracks>[number],
  mapped: ProductionPlanTrack[],
): ProductionPlanTrack {
  const source =
    mapped.find((t) => t.type === decided.type)
    ?? mapped.find((t) => decided.type === 'chords' && t.type === 'chords')
    ?? mapped.find((t) => decided.type === 'melody' && (t.type === 'melody' || t.type === 'lead'));
  const density = decided.density ?? source?.density;
  const track: ProductionPlanTrack = {
    type: decided.type,
    instrumentHint: decided.instrumentHint,
    role: decided.role,
    activeIn: decided.activeIn,
  };
  if (source?.pattern) Object.assign(track, { pattern: source.pattern });
  if (source?.style) Object.assign(track, { style: source.style });
  if (source?.sync) Object.assign(track, { sync: source.sync });
  if (source?.voicing) Object.assign(track, { voicing: source.voicing });
  if (source?.presence) Object.assign(track, { presence: source.presence });
  if (source?.target) Object.assign(track, { target: source.target });
  if (typeof density === 'number') Object.assign(track, { density });
  return track;
}

function tracksFromOrchestration(
  action: MusicAction,
  prompt: string,
  mapped: ProductionPlanTrack[],
  genre: string,
  mood: string,
  seedToken: string,
): ProductionPlanTrack[] {
  const params = action.parameters as Record<string, JsonValue>;
  const existing = parseOrchestrationDecision(params.orchestrationPlan);
  const musicPlan = asRecord(params.musicPlan);
  const structure = mapStructure(musicPlan?.structure);
  const decision = existing ?? buildOrchestrationDecision(
    {
      genre,
      mood,
      prompt,
      structure: structure.map((entry) => ({
        section: entry.section,
        bars: entry.bars,
        ...(entry.behavior ? { behavior: entry.behavior } : {}),
      })),
      tracks: mapped.map((track) => ({
        type: track.type,
        ...(track.instrumentHint ? { instrumentHint: track.instrumentHint } : {}),
        ...(typeof track.density === 'number' ? { density: track.density } : {}),
        ...(track.pattern ? { pattern: track.pattern } : {}),
        ...(track.style ? { style: track.style } : {}),
        ...(track.voicing ? { voicing: track.voicing } : {}),
        ...(track.presence ? { presence: track.presence } : {}),
        ...(track.target ? { target: track.target } : {}),
        ...(track.sync ? { sync: track.sync } : {}),
      })),
    },
    seedToken,
  );
  return toProductionPlanTracks(decision).map((track) => mergePlanTrackFields(track, mapped));
}

const SECTION_KINDS = new Set<string>([
  'intro',
  'verse',
  'chorus',
  'bridge',
  'outro',
  'build',
  'break',
]);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function num(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function energyFromMood(mood: string): number {
  const m = mood.toLowerCase();
  if (m === 'energetic') return 0.85;
  if (m === 'focused') return 0.65;
  if (m === 'emotional') return 0.55;
  if (m === 'chill') return 0.35;
  return 0.6;
}

function mapExpressive(raw: Record<string, unknown>): ProductionPlanExpressive | undefined {
  const contour = raw.melodicContour;
  const role = raw.melodicRole;
  const arc = raw.dynamicArc;
  const out: ProductionPlanExpressive = {
    ...(contour === 'ascending' ||
    contour === 'descending' ||
    contour === 'arch' ||
    contour === 'wave'
      ? { melodicContour: contour }
      : {}),
    ...(role === 'hook' || role === 'answer' || role === 'counter' || role === 'ambient'
      ? { melodicRole: role }
      : {}),
    ...(typeof raw.chordToneBias === 'number' ? { chordToneBias: raw.chordToneBias } : {}),
    ...(raw.phraseLengthBars === 2 || raw.phraseLengthBars === 4
      ? { phraseLengthBars: raw.phraseLengthBars }
      : {}),
    ...(typeof raw.repetitionVsVariation === 'number'
      ? { repetitionVsVariation: raw.repetitionVsVariation }
      : {}),
    ...(arc === 'lift_to_chorus' || arc === 'flat' || arc === 'crescendo'
      ? { dynamicArc: arc }
      : {}),
  };
  return Object.keys(out).length > 0 ? out : undefined;
}

function defaultTracksForGenre(
  genre: string,
  prompt: string,
  mood: string,
): ProductionPlanTrack[] {
  const g = genre.toLowerCase();
  const p = prompt.toLowerCase();
  const wantsLead = /\b(lead|melody|hook|solo|flute|sax|vocal-?like)\b/.test(p);

  if (g.includes('lofi') || g.includes('lo-fi') || g.includes('ambient')) {
    const tracks: ProductionPlanTrack[] = [
      { type: 'drums', density: mood === 'chill' ? 0.45 : 0.55 },
      { type: 'bass', style: 'warm' },
      { type: 'chords', voicing: 'jazzy' },
      { type: 'pads' },
    ];
    if (wantsLead) {
      tracks.push({ type: 'melody', presence: 'optional lead' });
    }
    return tracks;
  }

  if (g.includes('ballad') || /\bpiano ballad\b/.test(p)) {
    return [
      { type: 'drums', density: 0.3 },
      { type: 'bass' },
      { type: 'chords' },
      { type: 'pads' },
      ...(wantsLead ? [{ type: 'melody' as const }] : []),
    ];
  }

  // Generic default — include melody unless chill ambient-like mood without intent
  const tracks: ProductionPlanTrack[] = [
    { type: 'drums' },
    { type: 'bass' },
    { type: 'chords' },
    { type: 'pads' },
  ];
  if (wantsLead || mood === 'energetic' || !g.includes('chill')) {
    tracks.splice(3, 0, { type: 'melody' });
  }
  return tracks;
}

function mapTracks(
  rawTracks: unknown,
  genre: string,
  prompt: string,
  mood: string,
): ProductionPlanTrack[] {
  if (!Array.isArray(rawTracks) || rawTracks.length === 0) {
    return defaultTracksForGenre(genre, prompt, mood);
  }
  const mapped = rawTracks.map((item) => {
    const t = asRecord(item) ?? { type: 'other' };
    const type = str(t.type, 'other');
    const track: ProductionPlanTrack = {
      type,
      ...(typeof t.pattern === 'string' ? { pattern: t.pattern } : {}),
      ...(typeof t.style === 'string' ? { style: t.style } : {}),
      ...(typeof t.sync === 'string' ? { sync: t.sync } : {}),
      ...(typeof t.voicing === 'string' ? { voicing: t.voicing } : {}),
      ...(typeof t.presence === 'string' ? { presence: t.presence } : {}),
      ...(typeof t.target === 'string' ? { target: t.target } : {}),
      ...(typeof t.instrumentHint === 'string'
        ? { instrumentHint: t.instrumentHint }
        : {}),
      ...(typeof t.density === 'number' ? { density: t.density } : {}),
    };
    return track;
  });

  // Lofi / ambient: drop planner-forced melody unless prompt asks for lead;
  // ensure pads are present for the v1 default stack.
  const g = genre.toLowerCase();
  if (g.includes('lofi') || g.includes('lo-fi') || g.includes('ambient')) {
    const wantsLead = /\b(lead|melody|hook|solo|flute|sax)\b/.test(prompt.toLowerCase());
    let next = wantsLead
      ? mapped
      : mapped.filter((t) => t.type !== 'melody' && t.type !== 'lead');
    if (!next.some((t) => t.type === 'pads')) {
      next = [...next, { type: 'pads' }];
    }
    if (
      !next.some((t) => t.type === 'chords') &&
      !next.some((t) => t.type === 'pads')
    ) {
      next = [...next, { type: 'chords', voicing: 'jazzy' }];
    }
    return next;
  }
  return mapped;
}

function mapStructure(raw: unknown): ProductionPlan['structure'] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [{ section: 'verse', bars: 8 }];
  }
  return raw.map((item) => {
    const e = asRecord(item) ?? {};
    const sectionRaw = str(e.section, 'verse');
    const section = (
      SECTION_KINDS.has(sectionRaw) ? sectionRaw : 'verse'
    ) as ProductionPlanSectionKind;
    return {
      section,
      bars: Math.max(1, Math.round(num(e.bars, 4))),
      ...(typeof e.behavior === 'string' ? { behavior: e.behavior } : {}),
    };
  });
}

/** Matches Tansen `MAX_BARS` in training/generation/tes1.py. */
export const PRODUCTION_PLAN_MAX_BARS = 64;

/**
 * Production length from MusicPlan structure (and optional duration), never silently capped at 16.
 * A 68-bar structure becomes 64 so Tansen's bar index stays in range.
 */
export function ideaBarsFromStructure(
  structure: ProductionPlan['structure'],
  durationMinutes?: number,
  tempoBpm?: number,
): number {
  const structureTotal = structure.reduce((s, e) => s + Math.max(1, e.bars), 0);
  let total = structureTotal > 0 ? structureTotal : 8;
  if (
    typeof durationMinutes === 'number' &&
    durationMinutes > 0 &&
    typeof tempoBpm === 'number' &&
    tempoBpm > 0
  ) {
    const fromDuration = Math.max(1, Math.round((durationMinutes * tempoBpm) / 4));
    total = Math.max(total, fromDuration);
  }
  return Math.min(PRODUCTION_PLAN_MAX_BARS, Math.max(1, total));
}

/**
 * Build a planner-agnostic ProductionPlan from a create_song MusicAction.
 * Prefer musicPlan; fill gaps from flat create_song parameters.
 * Does not import Gemini or MusicPlan Zod schemas (planner-agnostic boundary).
 */
export function buildProductionPlanFromCreateSong(
  action: MusicAction,
  prompt: string,
  planner?: ProductionPlanPlannerMeta,
): ProductionPlan {
  if (action.type !== 'create_song') {
    throw new Error('buildProductionPlanFromCreateSong expects create_song action');
  }

  const params = action.parameters as Record<string, JsonValue>;
  const musicPlan = asRecord(params.musicPlan);

  const genre = str(musicPlan?.genre ?? params.genre ?? params.style, 'electronic');
  const mood = str(musicPlan?.mood ?? params.mood, 'energetic');
  const tempoBpm = num(musicPlan?.tempo ?? params.bpm ?? params.tempo, 120);
  const key = str(musicPlan?.key ?? params.key, 'C major');

  const structure = mapStructure(musicPlan?.structure);
  const harmonyRaw = asRecord(musicPlan?.harmony);
  const progression = Array.isArray(harmonyRaw?.progression)
    ? harmonyRaw!.progression.map(String)
    : Array.isArray(params.chordProgression)
      ? (params.chordProgression as unknown[]).map(String)
      : Array.isArray(params.progression)
        ? (params.progression as unknown[]).map(String)
        : ['I', 'V', 'vi', 'IV'];

  const voicingMotion = harmonyRaw?.voicingMotion;
  const harmony: ProductionPlan['harmony'] = {
    progression,
    rhythmPattern: str(
      harmonyRaw?.rhythmPattern ?? params.harmonyRhythmPattern,
      'on-the-beat',
    ),
    ...(voicingMotion === 'smooth' ||
    voicingMotion === 'open' ||
    voicingMotion === 'cluster'
      ? { voicingMotion: voicingMotion as 'smooth' | 'open' | 'cluster' }
      : {}),
  };

  const seedToken =
    (typeof params.orchestrationSeed === 'string' && params.orchestrationSeed)
    || (typeof planner?.id === 'string' && planner.id)
    || `${prompt.trim()}:${genre}`;
  const tracks = tracksFromOrchestration(
    action,
    prompt,
    mapTracks(musicPlan?.tracks, genre, prompt, mood),
    genre,
    mood,
    seedToken,
  );
  const expressive = musicPlan?.expressive
    ? mapExpressive(asRecord(musicPlan.expressive) ?? {})
    : undefined;

  const energy =
    typeof params.energy === 'number'
      ? Math.min(1, Math.max(0, params.energy))
      : energyFromMood(mood);

  const bassStyle =
    typeof params.bassStyle === 'string'
      ? params.bassStyle
      : tracks.find((t) => t.type === 'bass')?.style;

  return {
    schemaVersion: PRODUCTION_PLAN_SCHEMA_VERSION,
    prompt: prompt.trim(),
    ...(planner ? { planner } : {}),
    genre,
    mood,
    tempoBpm,
    key,
    bars: ideaBarsFromStructure(
      structure,
      typeof musicPlan?.durationMinutes === 'number' ? musicPlan.durationMinutes : undefined,
      tempoBpm,
    ),
    energy,
    structure,
    ...(typeof musicPlan?.durationMinutes === 'number'
      ? { durationMinutes: musicPlan.durationMinutes }
      : {}),
    harmony,
    tracks,
    ...(expressive ? { expressive } : {}),
    ...(typeof params.drumComplexity === 'number'
      ? { drumComplexity: params.drumComplexity }
      : {}),
    ...(typeof params.noteDensity === 'number' ? { noteDensity: params.noteDensity } : {}),
    ...(bassStyle !== undefined ? { bassStyle } : {}),
    ...(typeof params.melodyIdea === 'string' ? { melodyIdea: params.melodyIdea } : {}),
    ...(typeof params.chordStyle === 'string' ? { chordStyle: params.chordStyle } : {}),
    ...(typeof params.harmonicStyle === 'string'
      ? { harmonicStyle: params.harmonicStyle }
      : {}),
    ...(typeof params.energyProfile === 'string' || Array.isArray(params.energyProfile)
      ? { energyProfile: params.energyProfile as number[] | string }
      : {}),
    extensions: {
      createSongParamKeys: Object.keys(params).sort(),
    },
  };
}
