export type AcousticGuitarStyleId =
  | 'modern_acoustic'
  | 'fingerpicked'
  | 'soft_strummed'
  | 'melodic_rap_guitar'
  | 'lofi_acoustic'
  | 'emotional_acoustic'
  | 'punjabi_acoustic';

export type AcousticGuitarTexture = 'fingerpick' | 'broken' | 'strum' | 'syncopated' | 'sparse';

export interface AcousticGuitarStyleProfile {
  id: AcousticGuitarStyleId;
  texture: AcousticGuitarTexture;
  notesPerBar: [number, number];
  midiMin: number;
  midiMax: number;
  restProbability: number;
  syncopation: number;
  velocityRange: [number, number];
  humanizeMs: number;
  reverbSend: number;
  delayWet: number;
  strumSpreadBeats: number;
  fillRate: number;
  muteRate: number;
  phraseBars: 2 | 4;
  voiceCount: [number, number];
  altBass: boolean;
}

export const ACOUSTIC_GUITAR_STYLE_PROFILES: Record<AcousticGuitarStyleId, AcousticGuitarStyleProfile> = {
  modern_acoustic: {
    id: 'modern_acoustic',
    texture: 'broken',
    notesPerBar: [3.2, 5.4],
    midiMin: 52,
    midiMax: 76,
    restProbability: 0.16,
    syncopation: 0.28,
    velocityRange: [0.48, 0.74],
    humanizeMs: 11,
    reverbSend: 0.12,
    delayWet: 0.04,
    strumSpreadBeats: 0.018,
    fillRate: 0.14,
    muteRate: 0.08,
    phraseBars: 2,
    voiceCount: [3, 4],
    altBass: true,
  },
  fingerpicked: {
    id: 'fingerpicked',
    texture: 'fingerpick',
    notesPerBar: [5.2, 8.2],
    midiMin: 52,
    midiMax: 76,
    restProbability: 0.08,
    syncopation: 0.22,
    velocityRange: [0.44, 0.7],
    humanizeMs: 9,
    reverbSend: 0.14,
    delayWet: 0.05,
    strumSpreadBeats: 0.01,
    fillRate: 0.1,
    muteRate: 0.04,
    phraseBars: 2,
    voiceCount: [4, 5],
    altBass: true,
  },
  soft_strummed: {
    id: 'soft_strummed',
    texture: 'strum',
    notesPerBar: [6.4, 12],
    midiMin: 52,
    midiMax: 74,
    restProbability: 0.1,
    syncopation: 0.18,
    velocityRange: [0.5, 0.78],
    humanizeMs: 10,
    reverbSend: 0.13,
    delayWet: 0.03,
    strumSpreadBeats: 0.022,
    fillRate: 0.08,
    muteRate: 0.16,
    phraseBars: 2,
    voiceCount: [4, 5],
    altBass: false,
  },
  melodic_rap_guitar: {
    id: 'melodic_rap_guitar',
    texture: 'sparse',
    notesPerBar: [1.6, 3.4],
    midiMin: 57,
    midiMax: 76,
    restProbability: 0.34,
    syncopation: 0.4,
    velocityRange: [0.42, 0.68],
    humanizeMs: 12,
    reverbSend: 0.11,
    delayWet: 0.06,
    strumSpreadBeats: 0.016,
    fillRate: 0.18,
    muteRate: 0.06,
    phraseBars: 2,
    voiceCount: [3, 4],
    altBass: false,
  },
  lofi_acoustic: {
    id: 'lofi_acoustic',
    texture: 'fingerpick',
    notesPerBar: [2.4, 4.6],
    midiMin: 52,
    midiMax: 72,
    restProbability: 0.28,
    syncopation: 0.24,
    velocityRange: [0.36, 0.6],
    humanizeMs: 18,
    reverbSend: 0.16,
    delayWet: 0.05,
    strumSpreadBeats: 0.014,
    fillRate: 0.08,
    muteRate: 0.1,
    phraseBars: 2,
    voiceCount: [3, 4],
    altBass: true,
  },
  emotional_acoustic: {
    id: 'emotional_acoustic',
    texture: 'broken',
    notesPerBar: [3.6, 6.8],
    midiMin: 52,
    midiMax: 76,
    restProbability: 0.14,
    syncopation: 0.26,
    velocityRange: [0.46, 0.8],
    humanizeMs: 12,
    reverbSend: 0.18,
    delayWet: 0.06,
    strumSpreadBeats: 0.02,
    fillRate: 0.2,
    muteRate: 0.05,
    phraseBars: 2,
    voiceCount: [4, 5],
    altBass: true,
  },
  punjabi_acoustic: {
    id: 'punjabi_acoustic',
    texture: 'syncopated',
    notesPerBar: [4.8, 8.6],
    midiMin: 55,
    midiMax: 76,
    restProbability: 0.12,
    syncopation: 0.62,
    velocityRange: [0.5, 0.82],
    humanizeMs: 10,
    reverbSend: 0.1,
    delayWet: 0.05,
    strumSpreadBeats: 0.016,
    fillRate: 0.16,
    muteRate: 0.18,
    phraseBars: 2,
    voiceCount: [3, 5],
    altBass: true,
  },
};

export const ACOUSTIC_GUITAR_SECTION_DENSITY: Record<string, number> = {
  intro: 0.48,
  verse: 0.82,
  pre_chorus: 0.94,
  chorus: 1.12,
  drop: 1.05,
  post_chorus: 0.92,
  bridge: 0.9,
  break: 0.42,
  interlude: 0.7,
  build: 0.96,
  outro: 0.4,
};
