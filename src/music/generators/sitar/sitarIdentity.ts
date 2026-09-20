import { applyTrackInstrumentSelection } from '../../../common/audio';
import type { Track, TrackRole } from '../../../common/types';

export const SITAR_INSTRUMENT_ID = 'sitar' as const;
export const SITAR_GM_PROGRAM = 104;
export const SITAR_MIDI_MIN = 55;
export const SITAR_MIDI_MAX = 84;
/** Never place Sitar notes below this so 808/sub keep the bottom. */
export const SITAR_FLOOR = 52;

export function isSitarTrack(track: {
  type?: string;
  instrumentId?: string;
  gmProgram?: number;
}): boolean {
  if (track.instrumentId === SITAR_INSTRUMENT_ID) return true;
  if (track.type === 'sitar') return true;
  if (track.gmProgram === SITAR_GM_PROGRAM) return true;
  return false;
}

export function promptMentionsSitar(prompt: string | undefined): boolean {
  if (!prompt) return false;
  return /\bsitar\b/i.test(prompt);
}

export function stampSitarIdentity(track: Track, name = 'Sitar'): Track {
  const stamped = applyTrackInstrumentSelection(track, SITAR_INSTRUMENT_ID);
  const role: TrackRole = track.role && track.role !== 'harmony' ? track.role : 'lead';
  const keepName = track.name.trim().length > 0 && /\bsitar\b/i.test(track.name);
  return {
    ...stamped,
    type: 'sitar',
    role,
    name: keepName ? track.name : name,
    gmProgram: SITAR_GM_PROGRAM,
    instrumentId: SITAR_INSTRUMENT_ID,
  };
}
