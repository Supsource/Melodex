import { getInstrumentDefinition, isInstrumentId } from '../../audio/instruments/instrumentRegistry';
import { instrumentIdFromName } from '../../common/audio';
import type { TrackType } from '../../common/types';
import { isTextureFamilyTrackType } from '../../music/orchestrationDecision';
import { parseChordProgression } from '../harmony/chordSymbols';
import { buildSongIntent } from '../song-brain/SongBrain';
import type { ComposerIssue, ComposerScore, ComposerSource, CompositionMode } from '../composer/types';
import type { InstrumentRole, SectionType, SongIntent } from '../types';

const SECTION_TYPES: readonly SectionType[] = [
  'intro', 'verse', 'chorus', 'bridge', 'outro',
  'build', 'break', 'pre_chorus', 'drop', 'interlude',
];

export interface MusicPlanCompileInput {
  tempo: number;
  key: string;
  genre: string;
  mood: string;
  structure: Array<{ section: string; bars: number; behavior?: string }>;
  harmony: { progression: string[]; rhythmPattern: string };
  tracks: Array<{
    type: 'drums' | 'bass' | 'chords' | 'pads' | 'melody' | string;
    instrumentHint?: string;
    density?: number;
    pattern?: string;
    style?: string;
    sync?: string;
    voicing?: string;
    presence?: string;
    target?: string;
    activeIn?: string[];
  }>;
  expressive?: SongIntent['expressive'];
  compositionMode?: CompositionMode;
  composerScore?: ComposerScore;
  composerSource?: ComposerSource;
  composerIssues?: ComposerIssue[];
}

export interface ExistingTrackRef {
  id: string;
  type: string;
  name?: string;
  instrumentId?: string;
  gmProgram?: number;
  activeIn?: string[];
}

const PLAN_TYPE_TO_ROLE: Record<string, InstrumentRole['role']> = {
  drums: 'rhythm',
  bass: 'bass',
  chords: 'harmony',
  pads: 'texture',
  melody: 'melody',
  guitar: 'harmony',
  acoustic_guitar: 'harmony',
  lead: 'melody',
  sitar: 'melody',
};

const PLAN_TYPE_TO_ENGINE_TYPE: Record<string, string> = {
  drums: 'drums',
  bass: 'bass',
  chords: 'piano',
  pads: 'pad',
  melody: 'melody',
  guitar: 'guitar',
  acoustic_guitar: 'acoustic_guitar',
  lead: 'melody',
  sitar: 'sitar',
};

const ROLE_OCTAVE: Record<InstrumentRole['role'], number> = {
  rhythm: 3,
  bass: 2,
  harmony: 3,
  melody: 4,
  texture: 3,
  fx: 4,
};

export function trackTypeToPlanRole(trackType: string): InstrumentRole['role'] {
  switch (trackType as TrackType) {
    case 'drums':
    case 'kick':
    case 'snare':
    case 'hihat':
    case 'percussion':
      return 'rhythm';
    case 'bass':
    case 'sub_bass':
    case 'synth_bass':
      return 'bass';
    case 'piano':
    case 'electric_piano':
    case 'guitar':
    case 'acoustic_guitar':
    case 'electric_guitar':
    case 'strings':
    case 'organ':
    case 'violin':
    case 'cello':
      return 'harmony';
    case 'lead':
    case 'synth_lead':
    case 'pluck':
    case 'vocals':
    case 'sitar':
    case 'bansuri':
    case 'flute':
      return 'melody';
    case 'fx':
    case 'riser':
    case 'impact':
    case 'noise':
      return 'fx';
    default:
      return 'texture';
  }
}

function asSectionType(raw: string): SectionType {
  return SECTION_TYPES.includes(raw as SectionType) ? (raw as SectionType) : 'verse';
}

function gmForInstrument(instrumentId: string | undefined, fallback: number): number {
  if (!instrumentId) return fallback;
  return getInstrumentDefinition(instrumentId)?.programNumber ?? fallback;
}

function resolveHintInstrumentId(hint: string | undefined, trackType: TrackType): string | undefined {
  if (!hint || !hint.trim()) return undefined;
  if (isInstrumentId(hint)) return hint;
  return instrumentIdFromName(hint, trackType) ?? undefined;
}

function roleFromExisting(
  track: ExistingTrackRef,
  planTrack: MusicPlanCompileInput['tracks'][number] | undefined,
  role: InstrumentRole['role']
): InstrumentRole {
  const mappedType = (planTrack ? (PLAN_TYPE_TO_ENGINE_TYPE[planTrack.type] ?? track.type) : track.type) || track.type;
  const hintId = planTrack
    ? resolveHintInstrumentId(planTrack.instrumentHint, track.type as TrackType)
    : undefined;
  const instrumentId = track.instrumentId ?? hintId;
  const gmFallback = role === 'rhythm' ? 0 : role === 'bass' ? 33 : role === 'melody' ? 81 : 0;
  const isSupportHarmony = mappedType === 'guitar' || track.type === 'guitar' || track.type === 'acoustic_guitar';
  const isSub = track.type === 'sub_bass';
  const activeIn = track.activeIn && track.activeIn.length > 0
    ? [...track.activeIn]
    : planTrack?.activeIn && planTrack.activeIn.length > 0
      ? [...planTrack.activeIn]
      : undefined;
  return {
    trackId: track.id,
    name: track.name ?? planTrack?.type ?? track.type,
    type: mappedType,
    gmProgram: typeof track.gmProgram === 'number'
      ? track.gmProgram
      : gmForInstrument(instrumentId, gmFallback),
    role,
    octave: isSupportHarmony ? 4 : isSub ? 1 : ROLE_OCTAVE[role],
    densityMultiplier: typeof planTrack?.density === 'number' ? planTrack.density : 1,
    ...(activeIn ? { activeIn } : {}),
  };
}

function defaultRoleForPlanTrack(
  planTrack: MusicPlanCompileInput['tracks'][number],
  index: number
): InstrumentRole {
  const role = PLAN_TYPE_TO_ROLE[planTrack.type] ?? trackTypeToPlanRole(planTrack.type);
  const hintId = resolveHintInstrumentId(
    planTrack.instrumentHint,
    planTrack.type === 'chords' ? 'piano' : planTrack.type === 'melody' ? 'lead' : planTrack.type === 'pads' ? 'pads' : planTrack.type as TrackType
  );
  const engineType = PLAN_TYPE_TO_ENGINE_TYPE[planTrack.type] ?? planTrack.type;
  const gmFallback = role === 'rhythm' ? 0 : role === 'bass' ? 33 : role === 'melody' ? 81 : engineType === 'acoustic_guitar' ? 25 : 0;
  const isSupportHarmony = engineType === 'guitar';
  return {
    trackId: `plan-track-${index}`,
    name: planTrack.type,
    type: engineType,
    gmProgram: gmForInstrument(hintId, gmFallback),
    role,
    octave: isSupportHarmony ? 4 : ROLE_OCTAVE[role],
    densityMultiplier: typeof planTrack.density === 'number' ? planTrack.density : 1,
    ...(planTrack.activeIn && planTrack.activeIn.length > 0 ? { activeIn: [...planTrack.activeIn] } : {}),
  };
}

const PLAN_TYPE_PREFERRED_TRACK_TYPES: Record<string, string[]> = {
  drums: ['drums', 'kick', 'snare', 'hihat', 'percussion'],
  bass: ['bass', 'sub_bass', 'synth_bass'],
  chords: ['piano', 'electric_piano', 'organ'],
  pads: ['pads', 'ambient', 'ambient_pad', 'synth'],
  melody: ['lead', 'synth_lead', 'pluck', 'vocals', 'sitar'],
  guitar: ['guitar', 'acoustic_guitar', 'electric_guitar'],
  acoustic_guitar: ['acoustic_guitar'],
};

function findExistingTrackForPlan(
  planTrack: MusicPlanCompileInput['tracks'][number],
  midiTracks: ExistingTrackRef[],
  used: Set<string>
): ExistingTrackRef | undefined {
  const role = PLAN_TYPE_TO_ROLE[planTrack.type];
  const preferred = PLAN_TYPE_PREFERRED_TRACK_TYPES[planTrack.type];
  const unused = midiTracks.filter((t) => !used.has(t.id));
  const preferredTypes = preferred ?? [];
  return unused.find((t) => preferredTypes.includes(t.type))
    ?? unused.find((t) => trackTypeToPlanRole(t.type) === role);
}

export function compileInstrumentRoles(
  plan: MusicPlanCompileInput,
  existingTracks?: ExistingTrackRef[]
): InstrumentRole[] {
  const midiTracks = (existingTracks ?? []).filter((t) => t.type !== 'audio');
  if (midiTracks.length === 0) {
    const roles: InstrumentRole[] = [];
    for (let index = 0; index < plan.tracks.length; index += 1) {
      const track = plan.tracks[index]!;
      const role = PLAN_TYPE_TO_ROLE[track.type] ?? trackTypeToPlanRole(track.type);
      if (isTextureRole(role, track.type) && roles.some((existing) => isTextureRole(existing.role, existing.type))) {
        continue;
      }
      roles.push(defaultRoleForPlanTrack(track, index));
    }
    return roles;
  }

  const used = new Set<string>();
  const roles: InstrumentRole[] = [];

  for (const planTrack of plan.tracks) {
    const role = PLAN_TYPE_TO_ROLE[planTrack.type] ?? trackTypeToPlanRole(planTrack.type);
    const match = findExistingTrackForPlan(planTrack, midiTracks, used);
    if (match) {
      if (isTextureRole(role, match.type) && roles.some((existing) => isTextureRole(existing.role, existing.type))) {
        used.add(match.id);
        continue;
      }
      used.add(match.id);
      roles.push(roleFromExisting(match, planTrack, role));
    }
  }

  for (const track of midiTracks) {
    if (used.has(track.id)) continue;
    const role = trackTypeToPlanRole(track.type);
    if (isTextureRole(role, track.type) && roles.some((existing) => isTextureRole(existing.role, existing.type))) {
      continue;
    }
    const leftoverPlan = plan.tracks.find((p) => PLAN_TYPE_TO_ROLE[p.type] === role);
    roles.push(roleFromExisting(track, leftoverPlan, role));
  }

  return roles;
}

function isTextureRole(role: InstrumentRole['role'] | string, trackType: string): boolean {
  return role === 'texture' || isTextureFamilyTrackType(trackType);
}

export function compileMusicPlanToSongIntent(
  plan: MusicPlanCompileInput,
  seed: number | string,
  existingTracks?: ExistingTrackRef[]
): SongIntent {
  const planSections = plan.structure.map((entry, index) => ({
    id: `ai-${entry.section}-${index}`,
    type: asSectionType(entry.section),
    bars: Math.max(1, Math.round(entry.bars)),
  }));

  const parsed = parseChordProgression(plan.harmony.progression);
  if (!parsed.ok) {
    console.warn('[MusicPlan]', parsed.reason);
  }

  const numericSeed = typeof seed === 'number' ? seed : Number.parseInt(String(seed), 10);
  const intent = buildSongIntent({
    tempo: plan.tempo,
    key: plan.key,
    genre: plan.genre,
    mood: plan.mood,
    seed: Number.isFinite(numericSeed) ? numericSeed : undefined,
    durationBars: planSections.reduce((sum, s) => sum + s.bars, 0),
    planSections,
    instrumentRoles: compileInstrumentRoles(plan, existingTracks),
    explicitProgression: [...plan.harmony.progression],
    ...(parsed.ok ? {} : { harmonyFallbackReason: parsed.reason }),
    ...(plan.expressive ? { expressive: plan.expressive } : {}),
  });

  if (plan.compositionMode) intent.compositionMode = plan.compositionMode;
  if (plan.composerScore) intent.composerScore = plan.composerScore;
  if (plan.composerSource) intent.composerSource = plan.composerSource;
  if (plan.composerIssues && plan.composerIssues.length > 0) {
    intent.composerIssues = [...plan.composerIssues];
  }

  return intent;
}
