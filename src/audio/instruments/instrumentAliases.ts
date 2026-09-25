import type { InstrumentId } from './instrumentRegistry';

export function normalizeInstrumentQuery(value: string): string {
  return value.toLowerCase().replace(/[\s_\-()]+/g, '');
}

/**
 * Exact alias keys (after normalizeInstrumentQuery) → one canonical instrument id.
 * Search may still return multiple hits; instrumentIdFromName uses this table only.
 */
export const INSTRUMENT_ID_ALIASES: Readonly<Record<string, InstrumentId>> = {
  rhodes: 'rhodes',
  rhodespiano: 'rhodes',
  wurlitzer: 'rhodes',
  electricpiano: 'gm-004',
  ep: 'gm-004',
  epiano: 'gm-004',
  electricpiano1: 'gm-004',
  grandpiano: 'gm-000',
  acousticgrandpiano: 'gm-000',
  grand: 'gm-000',
  guitarjazz: 'jazzGuitar',
  jazzguitar: 'jazzGuitar',
  guitarjazzgm26: 'jazzGuitar',
  jazzguitargm26: 'jazzGuitar',
  rockguitar: 'guitar_electric',
  electricguitar: 'guitar_electric',
  acousticguitar: 'guitar_acoustic',
  steelguitar: 'guitar_acoustic',
  fingerpickedguitar: 'guitar_acoustic',
  fingerpickguitar: 'guitar_acoustic',
  uprightbass: 'gm-032',
  doublebass: 'gm-032',
  acousticbass: 'gm-032',
  mutedtrumpet: 'gm-059',
  '808': '808Bass',
  '808bass': '808Bass',
  sitar: 'sitar',
  indiansitar: 'sitar',
  trapsitar: 'sitar',
  punjabisitar: 'sitar',
  lofisitar: 'sitar',
  sitarhook: 'sitar'
};
