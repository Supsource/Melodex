import { getTrackClips } from './tracks';
import type { MusicProject, Track } from './types';

function trackHasNotes(track: Track): boolean {
  return getTrackClips(track).some((clip) => clip.notes.length > 0);
}

export function hasPlayableContent(project: MusicProject | null): boolean {
  if (!project) {
    return false;
  }

  const hasSolo = project.tracks.some((track) => track.solo);

  return project.tracks.some((track) => {
    if (track.muted || (hasSolo && !track.solo)) {
      return false;
    }

    return trackHasNotes(track);
  });
}
