import { getInstrumentDefinition, isInstrumentId } from '../audio/instruments/instrumentRegistry';
import { defaultInstrumentForTrackType } from '../common/audio';
import { defaultTrackDisplayName, isKnownTrackType, trackTypeFromLabel } from '../common/trackDisplay';
import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { Clip, MusicProject, Track, TrackRole, TrackType } from '../common/types';
import { isBassTrackType, isCounterMelodyTrack, resolvedTrackRole, tracksMatchingRole } from './notes';
import { resolveScopeBarRange, resolveScopeTracks, sectionBarRange } from './scope';
import type {
  BarRange,
  GeneratePatternChangeSpec,
  MusicalChangeSpec,
  MusicalEditProposal,
  MusicalMutation,
  PatternRole,
  PatternSubdivision,
  PatternType
} from './types';

export class CompileProposalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompileProposalError';
  }
}

function stamp(
  proposal: MusicalEditProposal,
  change: MusicalChangeSpec,
  mutation: MusicalMutation
): MusicalMutation {
  const withClip =
    change.clipId && mutationAcceptsClipId(mutation)
      ? { ...mutation, clipId: change.clipId }
      : mutation;
  return {
    ...withClip,
    source: 'ai',
    ...(proposal.id ? { proposalId: proposal.id } : {}),
    ...(change.operationId ? { operationId: change.operationId } : {})
  };
}

function mutationAcceptsClipId(mutation: MusicalMutation): boolean {
  return mutation.type !== 'setTempo'
    && mutation.type !== 'setKey'
    && mutation.type !== 'addTrack'
    && mutation.type !== 'removeTrack'
    && mutation.type !== 'setInstrumentation'
    && mutation.type !== 'addCounterMelody';
}

function uniqueTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks.filter((track) => {
    if (seen.has(track.id)) return false;
    seen.add(track.id);
    return true;
  });
}

function isSitarChange(change: { trackType?: string; instrumentId?: string; trackName?: string }): boolean {
  return change.trackType === 'sitar'
    || change.instrumentId === 'sitar'
    || /\bsitar\b/i.test(change.trackType ?? '')
    || /\bsitar\b/i.test(change.instrumentId ?? '')
    || /\bsitar\b/i.test(change.trackName ?? '');
}

function sitarCreateIdentity(change: { trackName?: string }): {
  trackType: TrackType;
  name: string;
  instrumentId: string;
  role: TrackRole;
} {
  const requested = change.trackName?.trim();
  return {
    trackType: 'sitar',
    name: requested && /\bsitar\b/i.test(requested) ? requested : 'Sitar',
    instrumentId: 'sitar',
    role: 'lead',
  };
}

function isAcousticGuitarChange(change: { trackType?: string; instrumentId?: string; trackName?: string }): boolean {
  return change.trackType === 'acoustic_guitar'
    || change.instrumentId === 'guitar_acoustic'
    || /\bacoustic guitar\b/i.test(change.trackType ?? '')
    || /\bacoustic guitar\b/i.test(change.instrumentId ?? '')
    || /\bacoustic guitar\b/i.test(change.trackName ?? '');
}

function acousticGuitarCreateIdentity(change: { trackName?: string }): {
  trackType: TrackType;
  name: string;
  instrumentId: string;
  role: TrackRole;
} {
  const requested = change.trackName?.trim();
  const lead = Boolean(requested && /\b(solo|lead)\b/i.test(requested) && !/\b(strum|chords?|rhythm)\b/i.test(requested));
  return {
    trackType: 'acoustic_guitar',
    name: requested && /\bacoustic guitar\b/i.test(requested) ? requested : 'Acoustic Guitar',
    instrumentId: 'guitar_acoustic',
    role: lead ? 'lead' : 'harmony',
  };
}

function harmonyTracks(project: MusicProject, specTrackId: string | undefined, scoped: Track[]): Track[] {
  if (specTrackId) {
    const found = project.tracks.find((track) => track.id === specTrackId);
    return found ? [found] : [];
  }
  const fromScope = scoped.filter((track) => tracksMatchingRole(project, 'harmony').some((h) => h.id === track.id));
  if (fromScope.length > 0) {
    return fromScope;
  }
  return tracksMatchingRole(project, 'harmony');
}

function densityTracks(project: MusicProject, specTrackId: string | undefined, scoped: Track[]): Track[] {
  if (specTrackId) {
    const found = project.tracks.find((track) => track.id === specTrackId);
    return found ? [found] : [];
  }
  const drums = scoped.filter((track) => tracksMatchingRole(project, 'drums').some((d) => d.id === track.id));
  if (drums.length > 0) {
    return drums;
  }
  const rhythm = tracksMatchingRole(project, 'drums');
  return rhythm.length > 0 ? rhythm : scoped;
}

export function compileProposal(proposal: MusicalEditProposal, project: MusicProject): MusicalMutation[] {
  if (!proposal.changes || proposal.changes.length === 0) {
    throw new CompileProposalError('Proposal has no musical changes to compile.');
  }

  const scopeRange = resolveScopeBarRange(project, proposal.scope);
  const onlyBars = proposal.constraints.find((constraint) => constraint.type === 'ONLY_CHANGE_BARS')?.barRange;
  const scopedTracks = resolveScopeTracks(project, proposal.scope);
  const mutations: MusicalMutation[] = [];

  for (const change of proposal.changes) {
    mutations.push(
      ...compileChange(change, project, proposal, scopedTracks, scopeRange, onlyBars).map((mutation) =>
        stamp(proposal, change, mutation)
      )
    );
  }

  if (mutations.length === 0) {
    throw new CompileProposalError('Proposal could not be compiled into musical mutations.');
  }
  return mutations;
}

function compileChange(
  change: MusicalChangeSpec,
  project: MusicProject,
  proposal: MusicalEditProposal,
  scopedTracks: Track[],
  scopeRange: ReturnType<typeof resolveScopeBarRange>,
  onlyBars: ReturnType<typeof resolveScopeBarRange>
): MusicalMutation[] {
  const chorusRange = sectionBarRange(
    project,
    proposal.scope.sectionTypes?.find((type) => type === 'chorus') ?? 'chorus'
  );
  const counterRange = proposal.changes.find((item) => item.kind === 'addCounterMelody')?.barRange;
  const barRange = change.kind === 'addCounterMelody'
    ? (change.barRange ?? onlyBars ?? proposal.scope.barRange ?? chorusRange ?? scopeRange)
    : change.kind === 'changeHarmony'
      ? (chorusRange ?? onlyBars ?? counterRange ?? change.barRange ?? scopeRange)
      : change.kind === 'generatePattern'
        ? (change.barRange
          ?? (change.sectionType ? sectionBarRange(project, change.sectionType) : undefined)
          ?? onlyBars
          ?? scopeRange)
        : (change.barRange ?? onlyBars ?? scopeRange);

  switch (change.kind) {
    case 'changeHarmony': {
      const intent = change.harmony ?? 'darker';
      const tracks = uniqueTracks(harmonyTracks(project, change.trackId, scopedTracks));
      if (tracks.length === 0) {
        throw new CompileProposalError('changeHarmony needs a harmony/chord/pad/piano track.');
      }
      return tracks.map((track) => ({
        type: 'changeHarmony' as const,
        trackId: track.id,
        ...(barRange ? { barRange } : {}),
        intent
      }));
    }
    case 'changeDensity': {
      const mode = change.density ?? 'sparser';
      const tracks = uniqueTracks(densityTracks(project, change.trackId, scopedTracks));
      if (tracks.length === 0) {
        throw new CompileProposalError('changeDensity needs a target track.');
      }
      return tracks.map((track) => ({
        type: 'changeDensity' as const,
        trackId: track.id,
        ...(barRange ? { barRange } : {}),
        mode
      }));
    }
    case 'changeVelocity': {
      if (typeof change.velocityDelta !== 'number') {
        throw new CompileProposalError('changeVelocity requires velocityDelta.');
      }
      const delta = change.velocityDelta;
      const tracks = change.trackId
        ? project.tracks.filter((track) => track.id === change.trackId)
        : scopedTracks;
      return uniqueTracks(tracks).map((track) => ({
        type: 'changeVelocity' as const,
        trackId: track.id,
        ...(barRange ? { barRange } : {}),
        delta
      }));
    }
    case 'transpose': {
      const tracks = change.trackId
        ? project.tracks.filter((track) => track.id === change.trackId)
        : scopedTracks;
      return uniqueTracks(tracks).map((track) => ({
        type: 'transpose' as const,
        trackId: track.id,
        ...(barRange ? { barRange } : {}),
        semitones: change.semitones ?? -2
      }));
    }
    case 'addCounterMelody': {
      if (project.tracks.some((track) => isCounterMelodyTrack(track))) {
        return [];
      }
      const range = barRange ?? parseFallbackBars(project);
      if (!range) {
        throw new CompileProposalError('addCounterMelody requires a bar range.');
      }
      const source = change.trackId
        ? project.tracks.find((track) => track.id === change.trackId)
        : (tracksMatchingRole(project, 'melody').find((track) => !isCounterMelodyTrack(track))
          ?? tracksMatchingRole(project, 'harmony').find((track) => !isCounterMelodyTrack(track)));
      if (!source || isCounterMelodyTrack(source)) {
        throw new CompileProposalError('addCounterMelody needs a melody source track.');
      }
      return [{ type: 'addCounterMelody', sourceTrackId: source.id, barRange: range }];
    }
    case 'setInstrumentation': {
      if (!change.trackId) {
        throw new CompileProposalError('setInstrumentation requires trackId.');
      }
      return [{
        type: 'setInstrumentation',
        trackId: change.trackId,
        ...(change.instrumentId ? { instrumentId: change.instrumentId } : {}),
        ...(typeof change.gmProgram === 'number' ? { gmProgram: change.gmProgram } : {})
      }];
    }
    case 'removeTrack': {
      if (!change.trackId) {
        throw new CompileProposalError('removeTrack requires trackId.');
      }
      return [{ type: 'removeTrack', trackId: change.trackId }];
    }
    case 'setTempo':
      if (typeof change.tempo !== 'number') {
        throw new CompileProposalError('setTempo requires tempo.');
      }
      return [{ type: 'setTempo', bpm: change.tempo }];
    case 'setKey':
      if (!change.key) {
        throw new CompileProposalError('setKey requires key.');
      }
      return [{ type: 'setKey', key: change.key }];
    case 'generatePattern':
      return [compileGeneratePattern(change, project, barRange)];
    case 'modifyNotes':
    case 'humanizeTiming':
    case 'changeDuration':
      return compileModifyNotes(change, project, scopedTracks, barRange);
    case 'addNotes':
      return compileAddOrReplaceNotes('addNotes', change, project, barRange);
    case 'removeNotes':
      return compileRemoveNotes(change, project, barRange);
    case 'replaceNotes':
      return compileAddOrReplaceNotes('replaceNotes', change, project, barRange);
    case 'addTrack':
      return compileAddTrack(change);
    case 'modifySection':
      return compileModifySection(change, project, proposal, scopedTracks, barRange);
    case 'resizeClip':
      return compileResizeClip(change, project, barRange);
    default:
      throw new CompileProposalError(`Unknown change kind: ${(change as MusicalChangeSpec).kind}`);
  }
}

function compileModifyNotes(
  change: MusicalChangeSpec,
  project: MusicProject,
  scopedTracks: Track[],
  barRange: ReturnType<typeof resolveScopeBarRange>
): MusicalMutation[] {
  const tracks = change.trackId
    ? project.tracks.filter((track) => track.id === change.trackId)
    : scopedTracks;
  if (tracks.length === 0) {
    throw new CompileProposalError(`${change.kind} needs a target track.`);
  }
  const velocityDelta = change.kind === 'modifyNotes' ? change.velocityDelta : undefined;
  const semitones = change.kind === 'modifyNotes' ? change.semitones : undefined;
  const durationScale =
    change.kind === 'changeDuration' ? (change.durationScale ?? 0.75) : change.durationScale;
  const timingHumanizeTicks =
    change.kind === 'humanizeTiming' ? (change.timingHumanizeTicks ?? 40) : change.timingHumanizeTicks;
  if (
    velocityDelta == null &&
    semitones == null &&
    durationScale == null &&
    timingHumanizeTicks == null
  ) {
    throw new CompileProposalError('modifyNotes requires velocityDelta, semitones, durationScale, or timingHumanizeTicks.');
  }
  return uniqueTracks(tracks).map((track) => ({
    type: 'modifyNotes' as const,
    trackId: track.id,
    ...(barRange ? { barRange } : {}),
    ...(velocityDelta != null ? { velocityDelta } : {}),
    ...(semitones != null ? { semitones } : {}),
    ...(durationScale != null ? { durationScale } : {}),
    ...(timingHumanizeTicks != null ? { timingHumanizeTicks } : {})
  }));
}

function compileAddOrReplaceNotes(
  type: 'addNotes' | 'replaceNotes',
  change: MusicalChangeSpec,
  project: MusicProject,
  barRange: ReturnType<typeof resolveScopeBarRange>
): MusicalMutation[] {
  if (!change.trackId) {
    throw new CompileProposalError(`${type} requires trackId.`);
  }
  if (!project.tracks.some((track) => track.id === change.trackId)) {
    throw new CompileProposalError(`${type} referenced missing track ${change.trackId}.`);
  }
  if (!change.notes || change.notes.length === 0) {
    throw new CompileProposalError(`${type} requires notes.`);
  }
  const range = change.barRange ?? barRange;
  if (type === 'addNotes') {
    return range
      ? [{ type: 'addNotes', trackId: change.trackId, notes: change.notes, barRange: range }]
      : [{ type: 'addNotes', trackId: change.trackId, notes: change.notes }];
  }
  return range
    ? [{ type: 'replaceNotes', trackId: change.trackId, notes: change.notes, barRange: range }]
    : [{ type: 'replaceNotes', trackId: change.trackId, notes: change.notes }];
}

function compileRemoveNotes(
  change: MusicalChangeSpec,
  project: MusicProject,
  barRange: ReturnType<typeof resolveScopeBarRange>
): MusicalMutation[] {
  if (!change.trackId) {
    throw new CompileProposalError('removeNotes requires trackId.');
  }
  if (!project.tracks.some((track) => track.id === change.trackId)) {
    throw new CompileProposalError(`removeNotes referenced missing track ${change.trackId}.`);
  }
  const range = change.barRange ?? barRange;
  if (range && change.noteIds && change.noteIds.length > 0) {
    return [{ type: 'removeNotes', trackId: change.trackId, barRange: range, noteIds: change.noteIds }];
  }
  if (range) {
    return [{ type: 'removeNotes', trackId: change.trackId, barRange: range }];
  }
  if (change.noteIds && change.noteIds.length > 0) {
    return [{ type: 'removeNotes', trackId: change.trackId, noteIds: change.noteIds }];
  }
  return [{ type: 'removeNotes', trackId: change.trackId }];
}

function compileAddTrack(change: MusicalChangeSpec): MusicalMutation[] {
  const sitar = isSitarChange(change) ? sitarCreateIdentity(change) : undefined;
  const acoustic = !sitar && isAcousticGuitarChange(change) ? acousticGuitarCreateIdentity(change) : undefined;
  const identity = sitar ?? acoustic;
  const trackType = identity?.trackType ?? change.trackType;
  if (!trackType) {
    throw new CompileProposalError('addTrack requires trackType.');
  }
  const trackId = change.trackId?.trim() || `tr-add-${trackType}`;
  return [{
    type: 'addTrack',
    trackId,
    name: identity?.name ?? (change.trackName?.trim() || defaultTrackDisplayName(trackType)),
    trackType,
    ...(identity?.instrumentId || change.instrumentId
      ? { instrumentId: identity?.instrumentId ?? change.instrumentId }
      : {}),
    role: identity?.role ?? patternRoleToTrackRole(change.role ?? 'accompaniment', trackType)
  }];
}

function compileModifySection(
  change: MusicalChangeSpec,
  project: MusicProject,
  proposal: MusicalEditProposal,
  scopedTracks: Track[],
  barRange: ReturnType<typeof resolveScopeBarRange>
): MusicalMutation[] {
  const mutations: MusicalMutation[] = [];
  if (typeof change.velocityDelta === 'number') {
    mutations.push(...compileModifyNotes({ ...change, kind: 'modifyNotes' }, project, scopedTracks, barRange));
  }
  if (change.density) {
    mutations.push(...compileChange(
      { ...change, kind: 'changeDensity' },
      project,
      proposal,
      scopedTracks,
      barRange,
      barRange
    ));
  }
  if (mutations.length === 0) {
    throw new CompileProposalError('modifySection requires explicit velocityDelta or density (or use modifyNotes / addNotes / removeNotes).');
  }
  return mutations;
}

function isGenericTrackTypeToken(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === 'string';
}

/** Registry id when the track type is itself an instrument (sitar). Otherwise the track-type default. */
function patternInstrumentId(trackType: TrackType, resolvedFromName: boolean): string {
  if (resolvedFromName && isInstrumentId(trackType)) {
    const definition = getInstrumentDefinition(trackType);
    if (definition) {
      return definition.id;
    }
  }
  return defaultInstrumentForTrackType(trackType);
}

function compileGeneratePattern(
  change: GeneratePatternChangeSpec,
  project: MusicProject,
  barRange: ReturnType<typeof resolveScopeBarRange>
): MusicalMutation {
  if (!barRange) {
    throw new CompileProposalError('generatePattern requires a bar range.');
  }
  const rawTrackType = change.trackType as string | undefined;
  const resolvedFromName = isGenericTrackTypeToken(rawTrackType)
    ? trackTypeFromLabel(change.trackName)
    : undefined;
  if (resolvedFromName) {
    change = { ...change, trackType: resolvedFromName };
  }
  const createType = change.trackType;
  if (createType && !isKnownTrackType(createType)) {
    throw new CompileProposalError(`generatePattern requires a valid trackType, not ${createType}.`);
  }
  const bassHost = isBassTrackType(createType)
    || (change.targetMode === 'reuse' && isBassTrackType(project.tracks.find((track) => track.id === change.trackId)?.type))
    || (change.targetMode === 'reuse' && isBassTrackType(createType));
  const patternType: PatternType = change.patternType
    ?? (bassHost ? 'rhythmic' : 'arpeggiated');
  const subdivision: PatternSubdivision = change.subdivision
    ?? (change.density === 'busier' ? '16th' : change.density === 'sparser' ? 'quarter' : defaultSubdivision(patternType));
  const octave = typeof change.octave === 'number' ? change.octave : (bassHost ? 3 : 4);
  const role: PatternRole = change.role ?? 'accompaniment';
  const existing = resolvePatternReuseTarget(project, change);
  if (existing) {
    return {
      type: 'generatePattern',
      trackId: existing.id,
      barRange,
      patternType,
      subdivision,
      octave,
      role,
      ...(change.clipId ? { clipId: change.clipId } : {})
    };
  }
  if (!change.trackType && !isSitarChange(change) && !isAcousticGuitarChange(change)) {
    throw new CompileProposalError('generatePattern create requires trackType.');
  }
  const sitar = isSitarChange(change) ? sitarCreateIdentity(change) : undefined;
  const acoustic = !sitar && isAcousticGuitarChange(change) ? acousticGuitarCreateIdentity(change) : undefined;
  const identity = sitar ?? acoustic;
  const trackType = identity?.trackType ?? change.trackType;
  if (!trackType || !isKnownTrackType(trackType)) {
    throw new CompileProposalError(`generatePattern create requires a valid trackType, not ${trackType}.`);
  }
  const name = identity?.name
    ?? ((resolvedFromName ? change.trackName?.trim() : undefined) || defaultTrackDisplayName(trackType));
  const trackId = `tr-pat-${trackType}-${barRange.startBar}-${barRange.endBar}`;
  return {
    type: 'generatePattern',
    trackId,
    createTrack: {
      name,
      trackType,
      instrumentId: identity?.instrumentId
        ?? (resolvedFromName
          ? patternInstrumentId(trackType, true)
          : (change.instrumentId ?? defaultInstrumentForTrackType(trackType))),
      role: identity?.role ?? patternRoleToTrackRole(role, trackType)
    },
    barRange,
    patternType,
    subdivision,
    octave,
    role
  };
}

function defaultSubdivision(patternType: PatternType): PatternSubdivision {
  return patternType === 'block' ? 'quarter' : '8th';
}

function patternRoleToTrackRole(role: PatternRole, trackType?: TrackType): TrackRole {
  if (trackType === 'sitar') {
    return 'lead';
  }
  if (trackType === 'acoustic_guitar') {
    return 'harmony';
  }
  if (isBassTrackType(trackType)) {
    return 'bass';
  }
  return role === 'rhythm' ? 'rhythm' : 'harmony';
}

function usablePatternHost(track: Track | undefined): track is Track {
  if (!track) {
    return false;
  }
  return !isCounterMelodyTrack(track) && resolvedTrackRole(track) !== 'melody';
}

function resolvePatternReuseTarget(project: MusicProject, change: GeneratePatternChangeSpec): Track | undefined {
  if (change.targetMode === 'create') {
    return undefined;
  }

  if (change.trackId) {
    const found = project.tracks.find((track) => track.id === change.trackId);
    if (found) {
      return found;
    }
    throw new CompileProposalError(`generatePattern could not reuse trackId ${change.trackId}.`);
  }

  if (change.targetMode !== 'reuse') {
    return undefined;
  }

  if (change.trackType) {
    const sameType = project.tracks.filter((track) => track.type === change.trackType && usablePatternHost(track));
    const wantedName = change.trackName?.trim().toLowerCase();
    if (wantedName) {
      const named = sameType.find((track) => track.name.trim().toLowerCase() === wantedName);
      if (named) {
        return named;
      }
    }
    if (sameType.length === 1) {
      return sameType[0];
    }
    if (sameType.length > 1) {
      throw new CompileProposalError(`generatePattern reuse is ambiguous for trackType ${change.trackType}.`);
    }
    throw new CompileProposalError(`generatePattern could not reuse trackType ${change.trackType}.`);
  }

  const wantedName = change.trackName?.trim().toLowerCase();
  if (wantedName) {
    const found = project.tracks.find((track) => track.name.trim().toLowerCase() === wantedName && usablePatternHost(track));
    if (found) {
      return found;
    }
    throw new CompileProposalError(`generatePattern could not reuse track named ${change.trackName}.`);
  }

  throw new CompileProposalError('generatePattern reuse requires trackId or trackType.');
}

function resolveResizeHostClip(track: Track, clipId: string | undefined, range?: BarRange): Clip | undefined {
  const clips = [...getTrackClips(track)].sort((left, right) => getClipStartBar(left) - getClipStartBar(right));
  if (clips.length === 0) {
    return undefined;
  }
  if (clipId) {
    return clips.find((clip) => clip.id === clipId);
  }
  if (!range) {
    return clips[0];
  }
  const overlapping = clips.find((clip) => {
    const start = getClipStartBar(clip);
    const end = start + getClipLength(clip);
    return start < range.endBar && end > range.startBar;
  });
  if (overlapping) {
    return overlapping;
  }
  const hint = range.startBar;
  return clips.reduce((best, clip) => (
    Math.abs(getClipStartBar(clip) - hint) < Math.abs(getClipStartBar(best) - hint) ? clip : best
  ));
}

function compileResizeClip(
  change: MusicalChangeSpec,
  project: MusicProject,
  barRange: ReturnType<typeof resolveScopeBarRange>
): MusicalMutation[] {
  const tracks = change.trackId
    ? project.tracks.filter((track) => track.id === change.trackId)
    : [];
  const track = tracks[0] ?? project.tracks.find((entry) => entry.id === change.trackId);
  if (!track) {
    throw new CompileProposalError('resizeClip requires trackId.');
  }
  const range = change.barRange ?? barRange;
  const host = resolveResizeHostClip(track, change.clipId, range);
  if (!host) {
    throw new CompileProposalError('resizeClip needs a clip on the target track.');
  }
  const startBar = range?.startBar ?? getClipStartBar(host);
  const endBar = range?.endBar ?? (startBar + Math.max(1, getClipLength(host)));
  if (endBar <= startBar) {
    throw new CompileProposalError('resizeClip requires a bar range with endBar > startBar.');
  }
  return [{
    type: 'resizeClip',
    trackId: track.id,
    clipId: host.id,
    barRange: { startBar, endBar }
  }];
}

function parseFallbackBars(project: MusicProject): { startBar: number; endBar: number } | undefined {
  const chorus = project.arrangement.find((section) => section.type === 'chorus');
  if (chorus) {
    return { startBar: chorus.startBar, endBar: chorus.startBar + chorus.length };
  }
  return undefined;
}
