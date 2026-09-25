import { resolveClipNotes } from './patterns';
import { getTrackClips } from './tracks';
import type { MusicProject, Track } from './types';

const AUDIO_FILE_EXT_RE = /\.(wav|mp3|flac|ogg|aiff?|m4a)$/i;

/**
 * True when `Track.source` is a remix/legacy stem path (filesystem, packaged `audio/…`,
 * or a bare audio filename). Provenance tokens such as `recipe` / `model_generated` are not paths.
 */
export function isFileAudioSource(source: string | undefined | null): source is string {
  if (typeof source !== 'string') {
    return false;
  }
  const s = source.trim();
  if (!s) {
    return false;
  }
  if (s.startsWith('file:') || s.startsWith('audio/')) {
    return true;
  }
  if (s.includes('/') || s.includes('\\')) {
    return true;
  }
  return AUDIO_FILE_EXT_RE.test(s);
}

export function trackHasAudioClips(track: Track): boolean {
  return getTrackClips(track).some((clip) => clip.kind === 'audio' && Boolean(clip.audioSource));
}

/** MIDI notes or a generated/imported audio file the mix bounce can render. */
export function trackHasExportableMixContent(track: Track, project?: MusicProject | null): boolean {
  return getTrackClips(track).some((clip) => {
    if (clip.muted) {
      return false;
    }
    if (clip.kind === 'audio') {
      return Boolean(clip.audioSource);
    }
    return resolveClipNotes(clip, project).length > 0;
  });
}

/** Legacy remix stem: file path on the track, no per-clip `audioSource`. */
export function isLegacyStemAudioTrack(track: Track): boolean {
  return isFileAudioSource(track.source) && !trackHasAudioClips(track);
}

function trackHasNotes(track: Track, project?: MusicProject | null): boolean {
  return getTrackClips(track).some((clip) => {
    if (clip.kind === 'audio') return true;
    return resolveClipNotes(clip, project).length > 0;
  });
}

function trackHasAudio(track: Track): boolean {
  return isFileAudioSource(track.source) || trackHasAudioClips(track);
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
