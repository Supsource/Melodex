import type { MusicProject, Track, TrackType } from '../../common/types';
import { isAudioInstrumentId } from '../../common/audio';
import type { InstrumentId } from '../../audio/instruments/instrumentRegistry';
import { isDrumFamilyTrack } from '../neuralRender/drumStem';

const DRUM_TYPES = new Set<TrackType>(['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion']);

/** Role remaps onto the Phase 4 synth pack / sampled kits. Generation-only. */
const GENRE_ROLE_PACK: Record<string, Partial<Record<TrackType, InstrumentId>>> = {
  edm: {
    bass: '808Bass',
    sub_bass: '808Bass',
    synth_bass: '808Bass',
    lead: 'supersawLead',
    synth_lead: 'festivalLead',
    pads: 'sidechainPad',
    ambient_pad: 'sidechainPad',
    pluck: 'pluckyLead'
  },
  hiphop: {
    bass: '808Bass',
    sub_bass: '808Bass',
    synth_bass: '808Bass',
    pads: 'darkTrapPad',
    ambient_pad: 'darkTrapPad'
  },
  pop: {
    lead: 'pluckyLead',
    synth_lead: 'pluckyLead',
    pluck: 'pluckyLead'
  }
};

function packKey(genre: string): string {
  const g = genre.toLowerCase();
  if (g.includes('edm') || g.includes('house') || g.includes('techno') || g.includes('dance')) return 'edm';
  if (g.includes('hip') || g.includes('trap') || g.includes('boom')) return 'hiphop';
  if (g.includes('pop')) return 'pop';
  return '';
}

/**
 * Point generated tracks at the synth pack / sampled kits instead of leftover GM IDs
 * (choir on an EDM pad, piano on a drum track, etc.).
 */
export function applyGenreSynthPack(project: MusicProject, genre: string): MusicProject {
  const key = packKey(genre);
  const pack = GENRE_ROLE_PACK[key];
  const sampledKit = key === 'edm' || key === 'hiphop' || key === 'pop' || genre.toLowerCase().includes('lofi');
  return {
    ...project,
    tracks: project.tracks.map((track) => remapTrack(track, pack, sampledKit))
  };
}

function remapTrack(
  track: Track,
  pack: Partial<Record<TrackType, InstrumentId>> | undefined,
  sampledKit: boolean
): Track {
  if (track.instrumentId && isAudioInstrumentId(track.instrumentId)) {
    return track;
  }
  if (DRUM_TYPES.has(track.type) || isDrumFamilyTrack(track)) {
    if (sampledKit) {
      return {
        ...track,
        instrumentId: 'drum_acoustic',
        rendererId: 'sampled:kit_lofi'
      };
    }
    return { ...track, instrumentId: 'trapKit' };
  }
  const fromPack = pack?.[track.type];
  if (fromPack && isAudioInstrumentId(fromPack)) {
    return { ...track, instrumentId: fromPack };
  }
  return track;
}
