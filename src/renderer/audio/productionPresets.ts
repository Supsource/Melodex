import { DEFAULT_AUX_DELAY_ID, DEFAULT_AUX_REVERB_ID } from '../../common/mixerSends';
import type { TrackInsertFx, TrackSend } from '../../common/types';
import { preferPaletteInstrumentId, type PaletteInstrumentId } from '../../audio/instruments/palette';
import type { FxKind } from './effectsChain';

export interface ProductionPreset {
  inserts: TrackInsertFx[];
  sends: { reverb: number; delay: number };
  pan: number;
}

const PRESETS: Record<PaletteInstrumentId, ProductionPreset> = {
  kit_acoustic_dry: {
    inserts: [
      { kind: 'eq', params: { lowGain: 1.5, lowFreq: 80, midGain: -1, midFreq: 350, midQ: 0.8, highGain: 1.2, highFreq: 7000 } },
      { kind: 'compressor', params: { threshold: -16, ratio: 3.2, attack: 0.008, release: 0.12 } },
      { kind: 'saturation', params: { drive: 0.12, tone: 0.4 } }
    ],
    sends: { reverb: 0.12, delay: 0 },
    pan: 0
  },
  kit_lofi: {
    inserts: [
      { kind: 'eq', params: { lowGain: 0.5, lowFreq: 90, midGain: 1.2, midFreq: 900, midQ: 0.7, highGain: -2.5, highFreq: 9000 } },
      { kind: 'saturation', params: { drive: 0.28, tone: 0.3 } },
      { kind: 'compressor', params: { threshold: -18, ratio: 2.5, attack: 0.01, release: 0.18 } }
    ],
    sends: { reverb: 0.22, delay: 0.05 },
    pan: 0
  },
  kit_trap: {
    inserts: [
      { kind: 'eq', params: { lowGain: 2.5, lowFreq: 70, midGain: -2, midFreq: 280, midQ: 0.9, highGain: 2, highFreq: 8000 } },
      { kind: 'compressor', params: { threshold: -14, ratio: 4, attack: 0.004, release: 0.1 } },
      { kind: 'saturation', params: { drive: 0.16, tone: 0.55 } }
    ],
    sends: { reverb: 0.08, delay: 0.04 },
    pan: 0
  },
  '808_clean_sub': {
    inserts: [
      { kind: 'eq', params: { lowGain: 3, lowFreq: 55, midGain: -3, midFreq: 400, midQ: 0.8, highGain: -6, highFreq: 4000 } },
      { kind: 'compressor', params: { threshold: -20, ratio: 3, attack: 0.02, release: 0.2 } }
    ],
    sends: { reverb: 0, delay: 0 },
    pan: 0
  },
  '808_distorted': {
    inserts: [
      { kind: 'eq', params: { lowGain: 2, lowFreq: 60, midGain: 1.5, midFreq: 700, midQ: 0.7, highGain: -4, highFreq: 5000 } },
      { kind: 'saturation', params: { drive: 0.42, tone: 0.35 } },
      { kind: 'compressor', params: { threshold: -18, ratio: 3.5, attack: 0.012, release: 0.16 } }
    ],
    sends: { reverb: 0.04, delay: 0 },
    pan: 0
  },
  bass_pick_electric: {
    inserts: [
      { kind: 'eq', params: { lowGain: 1.5, lowFreq: 80, midGain: 0.8, midFreq: 800, midQ: 0.8, highGain: -1.5, highFreq: 4500 } },
      { kind: 'compressor', params: { threshold: -18, ratio: 3, attack: 0.012, release: 0.14 } },
      { kind: 'saturation', params: { drive: 0.14, tone: 0.4 } }
    ],
    sends: { reverb: 0.06, delay: 0 },
    pan: -0.05
  },
  bass_synth_moog: {
    inserts: [
      { kind: 'eq', params: { lowGain: 2, lowFreq: 70, midGain: 1.2, midFreq: 600, midQ: 0.7, highGain: -2, highFreq: 4000 } },
      { kind: 'saturation', params: { drive: 0.22, tone: 0.38 } },
      { kind: 'compressor', params: { threshold: -16, ratio: 3.2, attack: 0.01, release: 0.15 } }
    ],
    sends: { reverb: 0.08, delay: 0 },
    pan: 0
  },
  piano_upright_close: {
    inserts: [
      { kind: 'eq', params: { lowGain: -2, lowFreq: 250, midGain: 0.5, midFreq: 1200, midQ: 0.8, highGain: 1.5, highFreq: 4000 } },
      { kind: 'compressor', params: { threshold: -18, ratio: 2.5, attack: 0.01, release: 0.15 } },
      { kind: 'saturation', params: { drive: 0.08, tone: 0.42 } }
    ],
    sends: { reverb: 0.18, delay: 0 },
    pan: -0.1
  },
  piano_grand_studio: {
    inserts: [
      { kind: 'eq', params: { lowGain: -1, lowFreq: 200, midGain: 0.4, midFreq: 1400, midQ: 0.7, highGain: 1.8, highFreq: 6500 } },
      { kind: 'compressor', params: { threshold: -20, ratio: 2.2, attack: 0.008, release: 0.18 } },
      { kind: 'saturation', params: { drive: 0.06, tone: 0.5 } }
    ],
    sends: { reverb: 0.22, delay: 0.04 },
    pan: -0.08
  },
  synth_analog_lead: {
    inserts: [
      { kind: 'eq', params: { lowGain: -2.5, lowFreq: 180, midGain: 1.5, midFreq: 1800, midQ: 0.8, highGain: 1.2, highFreq: 7000 } },
      { kind: 'saturation', params: { drive: 0.2, tone: 0.55 } },
      { kind: 'chorus', params: { rate: 0.28, depth: 0.0025, wet: 0.18 } }
    ],
    sends: { reverb: 0.16, delay: 0.12 },
    pan: 0.12
  },
  synth_pluck: {
    inserts: [
      { kind: 'eq', params: { lowGain: -1.5, lowFreq: 160, midGain: 1, midFreq: 2200, midQ: 0.9, highGain: 1.5, highFreq: 8000 } },
      { kind: 'compressor', params: { threshold: -16, ratio: 2.8, attack: 0.004, release: 0.1 } }
    ],
    sends: { reverb: 0.2, delay: 0.16 },
    pan: 0.18
  },
  pad_warm_analog: {
    inserts: [
      { kind: 'eq', params: { lowGain: -1, lowFreq: 120, midGain: 0.8, midFreq: 900, midQ: 0.6, highGain: -0.5, highFreq: 8000 } },
      { kind: 'chorus', params: { rate: 0.18, depth: 0.004, wet: 0.28 } },
      { kind: 'saturation', params: { drive: 0.1, tone: 0.35 } }
    ],
    sends: { reverb: 0.32, delay: 0.08 },
    pan: -0.2
  },
  pad_evolving_cinematic: {
    inserts: [
      { kind: 'eq', params: { lowGain: -0.5, lowFreq: 100, midGain: 0.6, midFreq: 700, midQ: 0.5, highGain: 1, highFreq: 9000 } },
      { kind: 'chorus', params: { rate: 0.12, depth: 0.005, wet: 0.34 } },
      { kind: 'saturation', params: { drive: 0.08, tone: 0.48 } }
    ],
    sends: { reverb: 0.42, delay: 0.12 },
    pan: 0.22
  },
  guitar_clean_strat: {
    inserts: [
      { kind: 'eq', params: { lowGain: -1.5, lowFreq: 140, midGain: 1.2, midFreq: 1600, midQ: 0.8, highGain: 1.4, highFreq: 5500 } },
      { kind: 'compressor', params: { threshold: -17, ratio: 2.6, attack: 0.008, release: 0.14 } },
      { kind: 'chorus', params: { rate: 0.4, depth: 0.002, wet: 0.12 } }
    ],
    sends: { reverb: 0.16, delay: 0.08 },
    pan: 0.15
  },
  guitar_nylon_intimate: {
    inserts: [
      { kind: 'eq', params: { lowGain: -1, lowFreq: 180, midGain: 0.8, midFreq: 1100, midQ: 0.7, highGain: 1.6, highFreq: 4800 } },
      { kind: 'compressor', params: { threshold: -19, ratio: 2.2, attack: 0.01, release: 0.16 } },
      { kind: 'saturation', params: { drive: 0.07, tone: 0.4 } }
    ],
    sends: { reverb: 0.2, delay: 0.05 },
    pan: -0.18
  }
};

export function getProductionPreset(instrumentId?: string): ProductionPreset | undefined {
  if (!instrumentId) {
    return undefined;
  }
  const preferred = preferPaletteInstrumentId(instrumentId);
  return PRESETS[preferred as PaletteInstrumentId];
}

export function presetSends(preset: ProductionPreset): TrackSend[] {
  return [
    { busId: DEFAULT_AUX_REVERB_ID, level: preset.sends.reverb, preFader: false },
    { busId: DEFAULT_AUX_DELAY_ID, level: preset.sends.delay, preFader: false }
  ];
}

export function isFxKind(value: string): value is FxKind {
  return ['reverb', 'delay', 'compressor', 'eq', 'distortion', 'chorus', 'saturation'].includes(value);
}
