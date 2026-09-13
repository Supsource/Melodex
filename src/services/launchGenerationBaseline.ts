/**
 * Launch recovery switches for create_song / core-music.
 * Flip LAUNCH_GENERATION_BASELINE to false to restore Mix Brain, PerformanceBrain,
 * ArrangementTimeline, Tansen, and sampled renderer stamps.
 */
import { getTrackClips } from '../common/tracks';
import { resolveClipNotes } from '../common/patterns';
import type { MusicProject, Track, TrackRole, TrackType } from '../common/types';

export const LAUNCH_GENERATION_BASELINE = true;

export const LAUNCH_BASELINE_SKIP_TANSEN = 'launch_baseline_skip_tansen';

export function stripSampledRendererIds(project: MusicProject): MusicProject {
  let stripped = 0;
  const tracks = project.tracks.map((track) => {
    if (typeof track.rendererId === 'string' && track.rendererId.startsWith('sampled:')) {
      stripped += 1;
      const { rendererId: _rendererId, ...rest } = track;
      return rest as Track;
    }
    return track;
  });
  if (stripped === 0) return project;
  return {
    ...project,
    tracks,
    metadata: {
      ...project.metadata,
      sampledRenderersStripped: stripped,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function unmuteGeneratedTracks(project: MusicProject): MusicProject {
  if (!project.tracks.some((track) => track.muted)) return project;
  return {
    ...project,
    tracks: project.tracks.map((track) => (track.muted ? { ...track, muted: false } : track)),
    metadata: {
      ...project.metadata,
      unmutedForLaunch: true,
    },
  };
}

export function stampLaunchGenerationMetadata(project: MusicProject): MusicProject {
  return {
    ...project,
    metadata: {
      ...project.metadata,
      generationSource: project.metadata?.generationSource ?? 'core-music',
      launchBaseline: true,
      polishApplied: false,
      performanceBrainApplied: false,
      arrangementTimelineApplied: false,
    },
  };
}

export function finalizeLaunchGeneration(project: MusicProject): MusicProject {
  if (!LAUNCH_GENERATION_BASELINE) return project;
  const next = stampLaunchGenerationMetadata(
    dropEmptyLaunchTracks(unmuteGeneratedTracks(stripSampledRendererIds(project))),
  );
  logLaunchProject('generated', next);
  return next;
}

const LAUNCH_TRACK_ROLE: Record<string, TrackRole> = {
  drums: 'drums',
  bass: 'bass',
  harmonicFoundation: 'harmony',
  harmonicSupport: 'harmony',
  padTexture: 'texture',
  lead: 'lead',
  melody: 'lead',
  counterMelody: 'lead',
  transitionalFx: 'fx',
  earCandy: 'fx',
};

export function launchTrackRole(role: string | undefined): TrackRole | undefined {
  if (!role) return undefined;
  return LAUNCH_TRACK_ROLE[role];
}

export interface LaunchOrchestrationTrack {
  role?: string;
  name: string;
  trackType: TrackType;
  instrumentId: string;
  gmProgram?: number;
  noteRangeMin?: number;
  noteRangeMax?: number;
  isPrimaryMelody?: boolean;
  isSecondaryMelody?: boolean;
  activeIn?: string[];
}

/** Coerce orchestration onto GM/SoundFont roles that core-music can actually fill. */
export function remapLaunchOrchestrationTrack<T extends LaunchOrchestrationTrack>(track: T): T {
  if (!LAUNCH_GENERATION_BASELINE) return track;
  const blob = `${track.instrumentId} ${track.name}`.toLowerCase();
  let next: T = { ...track };

  if (
    (next.role === 'drums' || next.trackType === 'drums' || next.trackType === 'percussion')
    && /shaker|tambourine|maracas|percussion_shaker/.test(blob)
  ) {
    next = {
      ...next,
      trackType: 'drums',
      instrumentId: 'dustyDrums',
      name: /shaker|tambourine|maracas/i.test(next.name) ? 'Drums' : next.name,
    };
  }

  if (
    next.role === 'harmonicFoundation'
    && next.trackType !== 'piano'
    && next.trackType !== 'electric_piano'
    && next.trackType !== 'organ'
    && next.trackType !== 'guitar'
  ) {
    next = {
      ...next,
      trackType: 'piano',
      instrumentId: 'rhodes',
      name: /synth|pad|analog|cloud/i.test(next.name) ? 'Chords' : next.name,
    };
  }

  if (next.trackType === 'electric_piano') {
    next = { ...next, trackType: 'piano', instrumentId: next.instrumentId || 'rhodes' };
  }

  if (next.role === 'lead' || next.role === 'melody') {
    next = {
      ...next,
      trackType: 'lead',
      isPrimaryMelody: true,
      instrumentId: next.instrumentId && !/shaker|drum|bass/i.test(next.instrumentId) ? next.instrumentId : 'lofiBell',
    };
  }

  return next;
}

export function dropEmptyLaunchTracks(project: MusicProject): MusicProject {
  const kept = project.tracks.filter((track) => {
    if (track.type === 'audio') return true;
    if (typeof track.stemPath === 'string' && track.stemPath.length > 0) return true;
    return trackNoteCount(track, project) > 0;
  });
  if (kept.length === 0 || kept.length === project.tracks.length) return project;
  const dropped = project.tracks
    .filter((track) => !kept.some((candidate) => candidate.id === track.id))
    .map((track) => track.name);
  return {
    ...project,
    tracks: kept,
    metadata: {
      ...project.metadata,
      droppedEmptyTracks: dropped,
    },
  };
}

function trackNoteCount(track: Track, project: MusicProject): number {
  return getTrackClips(track).reduce((sum, clip) => sum + resolveClipNotes(clip, project).length, 0);
}

export function logLaunchProject(stage: string, project: MusicProject, extra: Record<string, unknown> = {}): void {
  const tracks = project.tracks.map((track) => ({
    name: track.name,
    type: track.type,
    muted: Boolean(track.muted),
    notes: trackNoteCount(track, project),
    rendererId: track.rendererId ?? null,
  }));
  const arrangementBars = (project.arrangement ?? []).reduce((sum, section) => sum + (section.length || 0), 0);
  console.log(
    `[LaunchBaseline] ${stage}`,
    JSON.stringify({
      generationSource: project.metadata?.generationSource ?? null,
      durationBars: project.durationBars ?? null,
      arrangementBars,
      polishApplied: project.metadata?.polishApplied ?? false,
      mutedOrDropped: tracks.filter((track) => track.muted || track.notes === 0).map((track) => track.name),
      tracks,
      ...extra,
    }),
  );
}

export function logLaunchExport(files: string[], noteCount: number, durationSeconds: number): void {
  console.log(
    `[LaunchBaseline] export`,
    JSON.stringify({
      fileCount: files.length,
      noteCount,
      durationSeconds: Number(durationSeconds.toFixed(2)),
      files,
    }),
  );
}
