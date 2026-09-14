import type { MusicProject, Track, TrackType } from '../../common/types';
import { isAudioInstrumentId } from '../../common/audio';
import { getInstrumentDefinition, type InstrumentId } from '../../audio/instruments/instrumentRegistry';
import { isDrumFamilyTrack } from '../neuralRender/drumStem';
import { isElectronicAdjacentGenre } from '../../core-music/taste/genreFamily';
import { resolveSynthPatch } from '../../audio/instruments/synthPresetPack';

const DRUM_TYPES = new Set<TrackType>(['drums', 'kick', 'snare', 'hihat', 'clap', 'percussion']);
const GUITAR_TYPES = new Set<TrackType>(['guitar', 'acoustic_guitar', 'electric_guitar']);
const STRING_TYPES = new Set<TrackType>(['strings', 'violin', 'cello']);
const BASS_TYPES = new Set<TrackType>(['bass', 'sub_bass', 'synth_bass']);
const PIANO_TYPES = new Set<TrackType>(['piano', 'electric_piano']);
const PAD_TYPES = new Set<TrackType>(['pads', 'ambient', 'ambient_pad', 'choir_pad']);
const LEAD_TYPES = new Set<TrackType>(['lead', 'synth_lead', 'pluck']);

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
  lofi: {
    bass: 'lofiSubBass',
    sub_bass: 'lofiSubBass',
    pads: 'warmPad',
    ambient_pad: 'warmPad'
  },
  ambient: {
    bass: 'lofiSubBass',
    pads: 'warmPad',
    ambient_pad: 'warmPad'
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
  if (g.includes('lofi') || g.includes('chill')) return 'lofi';
  if (g.includes('ambient')) return 'ambient';
  if (g.includes('pop')) return 'pop';
  return '';
}

function isGenericGmId(id: string | undefined): boolean {
  return Boolean(id && /^gm-\d+$/i.test(id));
}

function gmProgramOf(track: Track): number | undefined {
  if (typeof track.gmProgram === 'number' && Number.isFinite(track.gmProgram)) return track.gmProgram;
  const id = track.instrumentId;
  if (id && /^gm-(\d+)$/i.test(id)) return Number(id.slice(3));
  return getInstrumentDefinition(track.instrumentId ?? '')?.programNumber;
}

function sampledRenderer(paletteId: string, current?: string): string {
  if (current?.startsWith('sampled:') || current?.startsWith('synth:')) return current;
  return `sampled:${paletteId}`;
}

function synthRenderer(patchId: string, current?: string): string {
  if (current?.startsWith('synth:') || current?.startsWith('sampled:')) return current;
  const resolved = resolveSynthPatch(patchId);
  return `synth:${resolved?.id ?? patchId}`;
}

function withInstrument(track: Track, instrumentId: InstrumentId, rendererId?: string): Track {
  if (!isAudioInstrumentId(instrumentId)) {
    return rendererId ? { ...track, rendererId } : track;
  }
  const definition = getInstrumentDefinition(instrumentId);
  const { gmProgram: _previousProgram, ...rest } = track;
  return {
    ...rest,
    instrumentId,
    ...(definition && !definition.isPercussion ? { gmProgram: definition.programNumber } : {}),
    ...(rendererId ? { rendererId } : {})
  };
}

function keepNamedInstrument(track: Track): boolean {
  const id = track.instrumentId;
  return Boolean(id && isAudioInstrumentId(id) && !isGenericGmId(id));
}

function bassSynthPatch(instrumentId: string, genre: string): string {
  const key = packKey(genre);
  if (key === 'edm' || key === 'hiphop') return instrumentId || '808Bass';
  return instrumentId || 'audialBass';
}

function padSynthPatch(instrumentId: string, genre: string): string {
  const key = packKey(genre);
  if (key === 'edm') return instrumentId || 'sidechainPad';
  if (key === 'hiphop') return instrumentId || 'darkTrapPad';
  if (key === 'lofi' || key === 'ambient') return 'audialPad';
  return instrumentId || 'audialPad';
}

function leadSynthPatch(instrumentId: string, genre: string): string {
  const key = packKey(genre);
  if (key === 'edm') return instrumentId || 'supersawLead';
  return instrumentId || 'bellLead';
}

/**
 * Point generated tracks at sampled palettes (WAVs when present, GM fallback otherwise)
 * instead of leftover GM IDs (choir on an EDM pad, string ensemble on a guitar track).
 */
export function applyGenreSynthPack(project: MusicProject, genre: string): MusicProject {
  const key = packKey(genre);
  const pack = GENRE_ROLE_PACK[key];
  const sampledKit =
    key === 'edm' || key === 'hiphop' || key === 'pop' || key === 'lofi' || key === 'ambient'
    || /jazz|rock|ambient|lofi/.test(genre.toLowerCase());
  const g = genre.toLowerCase();
  const electronic = isElectronicAdjacentGenre(g);
  return {
    ...project,
    tracks: project.tracks.map((track) => remapTrack(track, pack, sampledKit, g, electronic))
  };
}

function remapTrack(
  track: Track,
  pack: Partial<Record<TrackType, InstrumentId>> | undefined,
  sampledKit: boolean,
  genre: string,
  electronic: boolean
): Track {
  if (DRUM_TYPES.has(track.type) || isDrumFamilyTrack(track)) {
    const instrumentId: InstrumentId = keepNamedInstrument(track)
      ? (track.instrumentId as InstrumentId)
      : sampledKit
        ? 'dustyDrums'
        : 'trapKit';
    return withInstrument(
      track,
      instrumentId,
      sampledKit ? sampledRenderer('kit_lofi', track.rendererId) : track.rendererId
    );
  }

  if (GUITAR_TYPES.has(track.type)) {
    const program = gmProgramOf(track);
    const electric = track.type === 'electric_guitar' || genre.includes('rock') || genre.includes('edm');
    const mismatchedEnsemble = typeof program === 'number' && program >= 40 && program <= 55;
    const instrumentId: InstrumentId = keepNamedInstrument(track) && !mismatchedEnsemble
      ? (track.instrumentId as InstrumentId)
      : electric
        ? 'guitar_electric'
        : 'guitar_clean';
    return withInstrument(
      track,
      instrumentId,
      sampledRenderer(electric ? 'guitar_electric' : 'guitar_acoustic', track.rendererId)
    );
  }

  if (STRING_TYPES.has(track.type)) {
    const instrumentId: InstrumentId = keepNamedInstrument(track) ? (track.instrumentId as InstrumentId) : 'stringEnsemble';
    return withInstrument(track, instrumentId, sampledRenderer('string_ensemble', track.rendererId));
  }

  if (BASS_TYPES.has(track.type)) {
    const fromPack = pack?.[track.type];
    const instrumentId: InstrumentId =
      fromPack && isAudioInstrumentId(fromPack)
        ? fromPack
        : keepNamedInstrument(track)
          ? (track.instrumentId as InstrumentId)
          : 'lofiSubBass';
    if (electronic) {
      return withInstrument(track, instrumentId, synthRenderer(bassSynthPatch(instrumentId, genre), track.rendererId));
    }
    return withInstrument(
      track,
      instrumentId,
      sampledRenderer('bass_round', track.rendererId)
    );
  }

  if (PAD_TYPES.has(track.type) || /pad/i.test(`${track.name} ${track.instrumentId ?? ''}`)) {
    const fromPack = pack?.[track.type === 'pads' || PAD_TYPES.has(track.type) ? track.type : 'pads'];
    const instrumentId: InstrumentId =
      fromPack && isAudioInstrumentId(fromPack)
        ? fromPack
        : keepNamedInstrument(track)
          ? (track.instrumentId as InstrumentId)
          : 'warmPad';
    if (electronic) {
      return withInstrument(track, instrumentId, synthRenderer(padSynthPatch(instrumentId, genre), track.rendererId));
    }
    return withInstrument(track, instrumentId, track.rendererId);
  }

  if (LEAD_TYPES.has(track.type) && electronic) {
    const fromPack = pack?.[track.type];
    const instrumentId: InstrumentId =
      fromPack && isAudioInstrumentId(fromPack)
        ? fromPack
        : keepNamedInstrument(track)
          ? (track.instrumentId as InstrumentId)
          : 'supersawLead';
    return withInstrument(track, instrumentId, synthRenderer(leadSynthPatch(instrumentId, genre), track.rendererId));
  }

  if (PIANO_TYPES.has(track.type)) {
    const named = keepNamedInstrument(track) ? (track.instrumentId as InstrumentId) : undefined;
    const fromPack = pack?.[track.type];
    const instrumentId: InstrumentId =
      named
        ?? (fromPack && isAudioInstrumentId(fromPack) ? fromPack : 'feltPiano');
    if (electronic && /rhodes|electric/i.test(instrumentId)) {
      return withInstrument(track, instrumentId, synthRenderer('lofiRhodes', track.rendererId));
    }
    if (isGenericGmId(track.instrumentId) || !track.instrumentId || named) {
      return withInstrument(
        track,
        instrumentId,
        sampledRenderer('piano_grand_studio', track.rendererId)
      );
    }
  }

  if (track.instrumentId && isAudioInstrumentId(track.instrumentId) && !isGenericGmId(track.instrumentId)) {
    if (electronic && resolveSynthPatch(track.instrumentId)) {
      return { ...track, rendererId: synthRenderer(track.instrumentId, track.rendererId) };
    }
    return track;
  }

  const fromPack = pack?.[track.type];
  if (fromPack && isAudioInstrumentId(fromPack)) {
    if (electronic && resolveSynthPatch(fromPack)) {
      return withInstrument(track, fromPack, synthRenderer(fromPack, track.rendererId));
    }
    return withInstrument(track, fromPack);
  }
  return track;
}
