import { ensureProjectArrangement, getPrimaryClipsUnmerged, normalizeTrackClips } from './project';
import type { Clip, MusicProject, Track } from './types';

/**
 * Clips used for playback and editing: prefer `midiData.clips` when non-empty, else legacy `track.clips`
 * (must match timeline / `getPrimaryClipsUnmerged` or the engine schedules zero notes while blocks still render).
 */
export function getTrackClips(track: Pick<Track, 'clips' | 'midiData'>): Clip[] {
  return getPrimaryClipsUnmerged(track);
}

export function setTrackClips(track: Track, clips: Clip[]): Track {
  return {
    ...track,
    clips,
    midiData: {
      ...(track.midiData ?? {}),
      clips
    }
  };
}

export function syncTrackClips(track: Track): Track {
  const clips = getPrimaryClipsUnmerged(track);
  const seen = new Set<string>();
  const unique: Clip[] = [];
  for (const clip of clips) {
    if (clip.id && !seen.has(clip.id)) {
      seen.add(clip.id);
      unique.push(clip);
    }
  }
  return normalizeTrackClips(setTrackClips(track, unique));
}

export function syncProjectTracks(project: MusicProject): MusicProject {
  const arrangedProject = ensureProjectArrangement(project);

  return {
    ...arrangedProject,
    tracks: arrangedProject.tracks.map((track) => normalizeTrackClips(syncTrackClips(track), arrangedProject))
  };
}

export function shouldDisplayTrack(track: Track): boolean {
  const hasClips = getPrimaryClipsUnmerged(track).length > 0;
  const isUserCreated = Boolean(track.userCreated);
  const hasMidiData = Boolean(track.midiData);

  return isUserCreated || hasClips || hasMidiData;
}

export function cleanupProjectTracks(project: MusicProject): MusicProject {
  const normalized = syncProjectTracks(project);

  return {
    ...normalized,
    tracks: normalized.tracks.filter(shouldDisplayTrack)
  };
}
