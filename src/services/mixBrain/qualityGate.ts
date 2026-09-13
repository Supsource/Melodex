import type { MusicProject, Track, TrackType } from '../../common/types';
import { getTrackClips } from '../../common/tracks';

const DRUM_TYPES = new Set<TrackType>(['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion']);
const BASS_TYPES = new Set<TrackType>(['bass', 'sub_bass', 'synth_bass']);
const HARMONY_TYPES = new Set<TrackType>([
  'piano', 'electric_piano', 'organ', 'guitar', 'acoustic_guitar', 'electric_guitar', 'synth'
]);
const PAD_TYPES = new Set<TrackType>(['pads', 'ambient', 'ambient_pad', 'choir_pad', 'strings']);

function noteCount(track: Track): number {
  return getTrackClips(track).reduce((sum, clip) => sum + (clip.notes?.length ?? 0), 0);
}

function rolePriority(track: Track): number {
  if (DRUM_TYPES.has(track.type)) return 0;
  if (BASS_TYPES.has(track.type)) return 1;
  if (HARMONY_TYPES.has(track.type) || track.role === 'harmony') return 2;
  if (PAD_TYPES.has(track.type) || track.role === 'texture') return 3;
  if (track.type === 'lead' || track.role === 'lead' || track.role === 'melody') return 4;
  return 5;
}

function restageVolumes(tracks: Track[]): Track[] {
  const basses = tracks.filter((t) => !t.muted && BASS_TYPES.has(t.type));
  const pads = tracks.filter((t) => !t.muted && PAD_TYPES.has(t.type));
  const bassVol = basses.reduce((min, t) => Math.min(min, t.volume), Infinity);
  const padVol = pads.reduce((min, t) => Math.min(min, t.volume), Infinity);

  return tracks.map((track) => {
    if (track.muted) return track;
    let volume = Math.min(-2, track.volume);
    if (DRUM_TYPES.has(track.type) && Number.isFinite(bassVol) && volume > bassVol - 1) {
      volume = bassVol - 2;
    }
    if (PAD_TYPES.has(track.type) && Number.isFinite(bassVol) && volume > bassVol - 1) {
      volume = bassVol - 1;
    }
    if (PAD_TYPES.has(track.type) && Number.isFinite(padVol) && padVol > -6) {
      volume = Math.min(volume, -9);
    }
    return volume === track.volume ? track : { ...track, volume };
  });
}

/**
 * Fail-soft completeness/mix gate inspired by Audial's output validator.
 * Never throws — restages levels and mutes extra voices.
 */
export function applyGenerationQualityGate(project: MusicProject): MusicProject {
  const sounding = project.tracks
    .map((track, index) => ({ track, index, notes: noteCount(track) }))
    .filter((entry) => entry.notes > 0 && !entry.track.muted);

  const muteIds = new Set<string>();
  if (sounding.length > 6) {
    const ranked = [...sounding].sort((a, b) => {
      const p = rolePriority(a.track) - rolePriority(b.track);
      if (p !== 0) return p;
      return b.notes - a.notes;
    });
    for (const extra of ranked.slice(6)) {
      muteIds.add(extra.track.id);
    }
  }

  const tracks = restageVolumes(
    project.tracks.map((track) => (muteIds.has(track.id) ? { ...track, muted: true } : track))
  );

  const hasDrums = tracks.some((t) => !t.muted && noteCount(t) > 0 && DRUM_TYPES.has(t.type));
  const hasBass = tracks.some((t) => !t.muted && noteCount(t) > 0 && BASS_TYPES.has(t.type));
  const hasHarmony = tracks.some((t) =>
    !t.muted
    && noteCount(t) > 0
    && (HARMONY_TYPES.has(t.type) || PAD_TYPES.has(t.type) || t.role === 'harmony' || t.role === 'texture')
  );

  return {
    ...project,
    tracks,
    metadata: {
      ...project.metadata,
      qualityGateApplied: true,
      qualityGateVoicesMuted: muteIds.size,
      qualityGateHasBed: hasDrums && hasBass && hasHarmony,
    },
    updatedAt: new Date().toISOString(),
  };
}
