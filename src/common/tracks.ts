import { ensureProjectArrangement, normalizeTrackClips } from './project';
import type { Clip, MusicProject, Track } from './types';

export function getTrackClips(track: Pick<Track, 'clips' | 'midiData'>): Clip[] {
  const topLevelClips = track.clips ?? [];
  const midiClips = track.midiData?.clips ?? [];

  const seen = new Set<string>();
  const unique: Clip[] = [];

  for (const clip of topLevelClips) {
    if (clip.id && !seen.has(clip.id)) {
      seen.add(clip.id);
      unique.push(clip);
    }
  }

  for (const clip of midiClips) {
    if (clip.id && !seen.has(clip.id)) {
      seen.add(clip.id);
      unique.push(clip);
    }
  }

  return unique;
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
  const clips = getTrackClips(track);
  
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
