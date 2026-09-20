export type SitarStyleId =
  | 'modern_rap_sitar'
  | 'dark_trap_sitar'
  | 'melodic_rap_sitar'
  | 'punjabi_hiphop_sitar'
  | 'lofi_sitar';

export type SitarScaleMode = 'minor' | 'harmonic_minor' | 'dorian' | 'phrygian' | 'minor_pentatonic';

export interface SitarStyleProfile {
  id: SitarStyleId;
  notesPerBar: [number, number];
  midiMin: number;
  midiMax: number;
  restProbability: number;
  syncopation: number;
  ornamentRate: number;
  velocityRange: [number, number];
  humanizeMs: number;
  reverbSend: number;
  delayWet: number;
  scale: SitarScaleMode;
  contour: 'descending' | 'arch' | 'wave';
  pickupRate: number;
  phraseBars: 2 | 4;
}

export const SITAR_STYLE_PROFILES: Record<SitarStyleId, SitarStyleProfile> = {
  modern_rap_sitar: {
    id: 'modern_rap_sitar',
    notesPerBar: [1.1, 2.2],
    midiMin: 57,
    midiMax: 81,
    restProbability: 0.38,
    syncopation: 0.45,
    ornamentRate: 0.08,
    velocityRange: [0.52, 0.78],
    humanizeMs: 12,
    reverbSend: 0.12,
    delayWet: 0.16,
    scale: 'minor',
    contour: 'arch',
    pickupRate: 0.12,
    phraseBars: 2,
  },
  dark_trap_sitar: {
    id: 'dark_trap_sitar',
    notesPerBar: [0.7, 1.6],
    midiMin: 52,
    midiMax: 76,
    restProbability: 0.52,
    syncopation: 0.38,
    ornamentRate: 0.06,
    velocityRange: [0.46, 0.72],
    humanizeMs: 14,
    reverbSend: 0.16,
    delayWet: 0.14,
    scale: 'phrygian',
    contour: 'descending',
    pickupRate: 0.08,
    phraseBars: 2,
  },
  melodic_rap_sitar: {
    id: 'melodic_rap_sitar',
    notesPerBar: [1.6, 3.1],
    midiMin: 55,
    midiMax: 84,
    restProbability: 0.22,
    syncopation: 0.42,
    ornamentRate: 0.12,
    velocityRange: [0.55, 0.84],
    humanizeMs: 10,
    reverbSend: 0.13,
    delayWet: 0.18,
    scale: 'dorian',
    contour: 'arch',
    pickupRate: 0.16,
    phraseBars: 2,
  },
  punjabi_hiphop_sitar: {
    id: 'punjabi_hiphop_sitar',
    notesPerBar: [1.4, 2.8],
    midiMin: 57,
    midiMax: 84,
    restProbability: 0.24,
    syncopation: 0.58,
    ornamentRate: 0.18,
    velocityRange: [0.56, 0.86],
    humanizeMs: 11,
    reverbSend: 0.11,
    delayWet: 0.15,
    scale: 'harmonic_minor',
    contour: 'wave',
    pickupRate: 0.28,
    phraseBars: 2,
  },
  lofi_sitar: {
    id: 'lofi_sitar',
    notesPerBar: [0.8, 1.8],
    midiMin: 52,
    midiMax: 76,
    restProbability: 0.48,
    syncopation: 0.32,
    ornamentRate: 0.05,
    velocityRange: [0.38, 0.62],
    humanizeMs: 22,
    reverbSend: 0.14,
    delayWet: 0.12,
    scale: 'minor',
    contour: 'descending',
    pickupRate: 0.06,
    phraseBars: 2,
  },
};

export const SITAR_SECTION_DENSITY: Record<string, number> = {
  intro: 0.32,
  verse: 0.55,
  pre_chorus: 0.78,
  chorus: 1,
  drop: 0.95,
  post_chorus: 0.82,
  bridge: 0.48,
  break: 0.28,
  interlude: 0.4,
  build: 0.72,
  outro: 0.3,
};
