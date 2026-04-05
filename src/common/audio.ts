import type { AudioInstrumentId, TrackType } from './types';

const AUDIO_INSTRUMENT_IDS: AudioInstrumentId[] = [
  // Original GM / soundfont IDs
  'acoustic_grand_piano',
  'electric_bass_finger',
  'pad_2_warm',
  'string_ensemble_1',
  'acoustic_guitar_nylon',
  'electric_guitar_clean',
  'choir_aahs',
  'fx_4_atmosphere',
  'synth_drum',
  // Fallbacks (synth engine)
  'fallback_drums',
  'fallback_bass',
  'fallback_piano',
  'fallback_pad',
  'fallback_lead',
  'fallback_percussion',
  'fallback_strings',
  'fallback_guitar',
  'fallback_ambient',
  'fallback_vocals',
  'fallback_fx',
  'fallback_generic',
  // Lo-fi
  'vinylKit', 'dustyDrums', 'lofiBreakbeat', 'lofiSubBass', 'warmTapeBass',
  'rhodes', 'detunedPiano', 'feltPiano', 'warmPad', 'analogPad', 'tapePad',
  'jazzGuitar', 'lofiBell', 'softLead', 'vinylNoise', 'tapeHiss', 'rainAmbience',
  // Bollywood
  'tabla', 'dholak', 'mridangam', 'ghatam', 'kanjira',
  'bollywoodStrings', 'indianViolin', 'sarangi', 'tanpura',
  'bansuriFlute', 'shehnai', 'sitar', 'santoor',
  'acousticBollywoodGuitar', 'harmonium',
  // Cinematic
  'cinematicDrums', 'epicTaikos', 'hybridDrums',
  'lowStrings', 'highStrings', 'stringEnsemble', 'stringStaccato',
  'cinematicBrass', 'hornEnsemble', 'maleChoir', 'femaleChoir',
  'darkPad', 'atmosPad', 'evolvingPad', 'impactBoom', 'riser', 'reverseHit',
  // Hip-hop
  'trapKit', 'boomBapKit', '808Drums', '808Bass', 'distortedSub', 'slideBass',
  'trapLead', 'bellLead', 'squareLead', 'hiphopKeys', 'darkTrapPad', 'vintagePad',
  // EDM
  'edmKick', 'houseKit', 'bigRoomKit', 'futureBass', 'sawBass', 'reeseBass',
  'supersawLead', 'pluckyLead', 'festivalLead', 'sidechainPad', 'airyPad',
  // Jazz
  'jazzBrushKit', 'swingKit', 'uprightBass', 'grandPiano', 'jazzPiano',
  'hollowBodyGuitar', 'saxophone', 'trumpet', 'trombone', 'organ',
  // Rock
  'rockKit', 'arenaDrums', 'rockBass', 'distortedGuitar',
  'leadElectricGuitar', 'rhythmElectricGuitar', 'rockOrgan', 'synthLead',
  // Ambient
  'ambientPad', 'spacePad', 'shimmerPad', 'granularPad',
  'windTexture', 'oceanWaves', 'spaceDrone', 'atmosDrone',
  // World
  'djembe', 'udu', 'cajon', 'koto', 'erhu', 'oud', 'balalaika', 'panFlute',
];

export function defaultInstrumentForTrackType(type: TrackType): AudioInstrumentId {
  switch (type) {
    case 'drums':
      return 'fallback_drums';
    case 'bass':
      return 'electric_bass_finger';
    case 'piano':
      return 'acoustic_grand_piano';
    case 'pads':
    case 'synth':
      return 'pad_2_warm';
    case 'lead':
      return 'fallback_lead';
    case 'percussion':
      return 'fallback_percussion';
    case 'strings':
      return 'string_ensemble_1';
    case 'guitar':
      return 'acoustic_guitar_nylon';
    case 'ambient':
      return 'fallback_ambient';
    case 'vocals':
      return 'choir_aahs';
    case 'fx':
      return 'fx_4_atmosphere';
    default:
      return 'fallback_generic';
  }
}

const GM_SOUNDFONT_IDS: ReadonlySet<string> = new Set([
  'acoustic_grand_piano',
  'electric_bass_finger',
  'pad_2_warm',
  'string_ensemble_1',
  'acoustic_guitar_nylon',
  'electric_guitar_clean',
  'choir_aahs',
  'fx_4_atmosphere',
  'synth_drum',
]);

export function isSoundfontInstrumentId(instrumentId: AudioInstrumentId): boolean {
  return GM_SOUNDFONT_IDS.has(instrumentId);
}

export function isAudioInstrumentId(value: unknown): value is AudioInstrumentId {
  return typeof value === 'string' && AUDIO_INSTRUMENT_IDS.includes(value as AudioInstrumentId);
}
