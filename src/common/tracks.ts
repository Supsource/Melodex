import { ensureProjectArrangement, normalizeTrackClips } from './project';
import type { Clip, MusicProject, Track } from './types';

export function getTrackClips(track: Pick<Track, 'clips' | 'midiData'>): Clip[] {
  const topLevelClips = track.clips ?? [];
  const midiClips = track.midiData?.clips ?? [];

  if (topLevelClips.length === 0 && midiClips.length > 0) {
    return midiClips;
  }

  return topLevelClips.length > 0 ? topLevelClips : midiClips;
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
  return normalizeTrackClips(setTrackClips(track, getTrackClips(track)));
}

export function syncProjectTracks(project: MusicProject): MusicProject {
  const arrangedProject = ensureProjectArrangement(project);

  return {
    ...arrangedProject,
    tracks: arrangedProject.tracks.map((track) => normalizeTrackClips(syncTrackClips(track), arrangedProject))
  };
}

export function shouldDisplayTrack(track: Track): boolean {
  const hasClips = getTrackClips(track).length > 0;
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
