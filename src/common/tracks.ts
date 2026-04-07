import type { Clip, MusicProject, Track } from './types';

export function getTrackClips(track: Pick<Track, 'clips' | 'midiData'>): Clip[] {
  return track.clips ?? track.midiData?.clips ?? [];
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
  return setTrackClips(track, getTrackClips(track));
}

export function syncProjectTracks(project: MusicProject): MusicProject {
  return {
    ...project,
    tracks: project.tracks.map(syncTrackClips)
  };
}

export function shouldDisplayTrack(track: Track): boolean {
  return Boolean(track.userCreated) || getTrackClips(track).length > 0;
}

export function cleanupProjectTracks(project: MusicProject): MusicProject {
  const normalized = syncProjectTracks(project);

  return {
    ...normalized,
    tracks: normalized.tracks.filter(shouldDisplayTrack)
  };
}
