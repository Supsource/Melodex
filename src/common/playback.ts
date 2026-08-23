import { resolveClipNotes } from './patterns';
import { getTrackClips } from './tracks';
import type { MusicProject, Track } from './types';

function trackHasNotes(track: Track, project?: MusicProject | null): boolean {
  return getTrackClips(track).some((clip) => {
    if (clip.kind === 'audio') return true;
    return resolveClipNotes(clip, project).length > 0;
  });
}

function trackHasAudio(track: Track): boolean {
  return Boolean(track.source) || getTrackClips(track).some((clip) => clip.kind === 'audio' && Boolean(clip.audioSource));
}

function trackIsPlayable(track: Track, project?: MusicProject | null): boolean {
  return trackHasNotes(track, project) || trackHasAudio(track);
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

    return trackIsPlayable(track, project);
  });
}
