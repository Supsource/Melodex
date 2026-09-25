import { applyTrackInstrumentSelection } from '../../../common/audio';
import type { Track, TrackRole } from '../../../common/types';

export const ACOUSTIC_GUITAR_INSTRUMENT_ID = 'guitar_acoustic' as const;
export const ACOUSTIC_GUITAR_GM_PROGRAM = 25;
export const ACOUSTIC_GUITAR_MIDI_MIN = 52;
export const ACOUSTIC_GUITAR_MIDI_MAX = 76;
export const ACOUSTIC_GUITAR_FLOOR = 52;
/** Keep guitar midrange when an 808 / bass lane already owns the bottom. */
export const ACOUSTIC_GUITAR_FLOOR_WITH_BASS = 57;
export const ACOUSTIC_GUITAR_DISPLAY_NAME = 'Acoustic Guitar';

export function isAcousticGuitarTrack(track: {
  type?: string;
  instrumentId?: string;
  gmProgram?: number;
}): boolean {
  if (
    track.instrumentId === 'guitar_clean'
    || track.instrumentId === 'guitar_electric'
    || track.type === 'electric_guitar'
  ) {
    return false;
  }
  if (track.instrumentId === ACOUSTIC_GUITAR_INSTRUMENT_ID) return true;
  if (track.type === 'acoustic_guitar') return true;
  if (track.gmProgram === ACOUSTIC_GUITAR_GM_PROGRAM) return true;
  return false;
}

export function promptMentionsAcousticGuitar(prompt: string | undefined): boolean {
  if (!prompt) return false;
  const text = prompt.toLowerCase();
  if (/\belectric guitar\b/.test(text) && !/\bacoustic guitar\b/.test(text)) {
    return false;
  }
  if (/\bnylon guitar\b/.test(text) && !/\bacoustic guitar\b/.test(text)) {
    return false;
  }
  if (/\bacoustic guitar\b/.test(text) || /\bsteel[- ]?(?:string )?guitar\b/.test(text)) {
    return true;
  }
  if (/\bfingerpick(?:ed)? guitar\b/.test(text) && !/\belectric\b/.test(text)) {
    return true;
  }
  return false;
}

export function acousticGuitarRoleFromPrompt(prompt: string | undefined, current?: TrackRole): TrackRole {
  if (current === 'lead' || current === 'melody') {
    return 'lead';
  }
  if (prompt && /\b(solo|lead)\b/i.test(prompt) && !/\b(strum|chords?|rhythm|harmony)\b/i.test(prompt)) {
    return 'lead';
  }
  return 'harmony';
}

export function stampAcousticGuitarIdentity(track: Track, name = ACOUSTIC_GUITAR_DISPLAY_NAME): Track {
  const stamped = applyTrackInstrumentSelection(track, ACOUSTIC_GUITAR_INSTRUMENT_ID);
  const role = acousticGuitarRoleFromPrompt(name, track.role);
  const keepName = track.name.trim().length > 0 && promptMentionsAcousticGuitar(track.name);
  return {
    ...stamped,
    type: 'acoustic_guitar',
    role,
    name: keepName ? track.name : name,
    gmProgram: ACOUSTIC_GUITAR_GM_PROGRAM,
    instrumentId: ACOUSTIC_GUITAR_INSTRUMENT_ID,
  };
}

export function projectHasBassFloor(tracks: Array<{
  type?: string;
  name?: string;
  instrumentId?: string;
  role?: string;
}>): boolean {
  return tracks.some((track) => (
    track.type === 'bass'
    || track.type === 'sub_bass'
    || track.type === 'synth_bass'
    || track.role === 'bass'
    || /808/i.test(track.name ?? '')
    || /808/i.test(track.instrumentId ?? '')
  ));
}
