import type { TrackType } from '../common/types';
import { deterministicRange, deterministicUnit } from './grooveHumanizer';

export type MusicTemplate =
  | 'lofi_jazzy'
  | 'lofi_minimal'
  | 'lofi_ambient'
  | 'lofi_boom_bap'
  | 'lofi_full'
  | 'hiphop_classic'
  | 'hiphop_trap'
  | 'hiphop_dirty'
  | 'hiphop_full'
  | 'cinematic_epic'
  | 'cinematic_emotional'
  | 'cinematic_minimal'
  | 'cinematic_full'
  | 'edm_progressive'
  | 'edm_house'
  | 'edm_dubstep'
  | 'edm_full'
  | 'jazz_standard'
  | 'jazz_modal'
  | 'jazz_full'
  | 'rock_classic'
  | 'rock_full'
  | 'ambient_atmospheric'
  | 'ambient_drone'
  | 'ambient_full'
  | 'bollywood_classic'
  | 'bollywood_full';

export interface InstrumentWeight {
  type: string;
  weight: number;
  required: boolean;
  role: string;
}

export interface StyleProfile {
  template: MusicTemplate;
  trackCountRange: [min: number, max: number];
  instruments: InstrumentWeight[];
  noteDensity: number;
  rhythmSpacing: number;
  chordComplexity: number;
  swingAmount: number;
  genreBoost: string[];
}

function createLofiTemplates(): StyleProfile[] {
  return [
    {
      template: 'lofi_jazzy',
      trackCountRange: [6, 9],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'piano', weight: 0.85, required: true, role: 'harmony' },
        { type: 'electric_piano', weight: 0.7, required: false, role: 'harmony' },
        { type: 'guitar', weight: 0.6, required: false, role: 'harmony' },
        { type: 'strings', weight: 0.5, required: false, role: 'texture' },
        { type: 'ambient', weight: 0.3, required: false, role: 'texture' },
        { type: 'lead', weight: 0.4, required: false, role: 'melody' },
      ],
      noteDensity: 0.6,
      rhythmSpacing: 0.5,
      chordComplexity: 0.8,
      swingAmount: 0.12,
      genreBoost: ['lofi'],
    },
    {
      template: 'lofi_minimal',
      trackCountRange: [4, 6],
      instruments: [
        { type: 'kick', weight: 0.8, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.7, required: true, role: 'rhythm' },
        { type: 'bass', weight: 0.7, required: true, role: 'bass' },
        { type: 'pads', weight: 0.9, required: true, role: 'harmony' },
        { type: 'ambient', weight: 0.4, required: false, role: 'texture' },
        { type: 'pluck', weight: 0.3, required: false, role: 'melody' },
      ],
      noteDensity: 0.3,
      rhythmSpacing: 0.75,
      chordComplexity: 0.4,
      swingAmount: 0.05,
      genreBoost: ['lofi'],
    },
    {
      template: 'lofi_ambient',
      trackCountRange: [4, 5],
      instruments: [
        { type: 'pads', weight: 0.95, required: true, role: 'harmony' },
        { type: 'ambient', weight: 0.9, required: true, role: 'texture' },
        { type: 'bass', weight: 0.5, required: false, role: 'bass' },
        { type: 'synth', weight: 0.4, required: false, role: 'harmony' },
        { type: 'electric_piano', weight: 0.5, required: false, role: 'harmony' },
      ],
      noteDensity: 0.2,
      rhythmSpacing: 1.0,
      chordComplexity: 0.5,
      swingAmount: 0.02,
      genreBoost: ['lofi', 'ambient'],
    },
    {
      template: 'lofi_boom_bap',
      trackCountRange: [5, 7],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.85, required: true, role: 'rhythm' },
        { type: 'bass', weight: 0.95, required: true, role: 'bass' },
        { type: 'piano', weight: 0.8, required: true, role: 'harmony' },
        { type: 'lead', weight: 0.5, required: false, role: 'melody' },
        { type: 'fx', weight: 0.4, required: false, role: 'fx' },
        { type: 'percussion', weight: 0.5, required: false, role: 'rhythm' },
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.4,
      chordComplexity: 0.6,
      swingAmount: 0.18,
      genreBoost: ['lofi', 'hiphop'],
    },
    {
      template: 'lofi_full',
      trackCountRange: [8, 12],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'percussion', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.95, required: true, role: 'bass' },
        { type: 'piano', weight: 0.85, required: true, role: 'harmony' },
        { type: 'electric_piano', weight: 0.7, required: false, role: 'harmony' },
        { type: 'guitar', weight: 0.6, required: false, role: 'harmony' },
        { type: 'strings', weight: 0.5, required: false, role: 'texture' },
        { type: 'ambient', weight: 0.4, required: false, role: 'texture' },
        { type: 'lead', weight: 0.6, required: false, role: 'melody' },
        { type: 'pluck', weight: 0.4, required: false, role: 'melody' },
        { type: 'fx', weight: 0.3, required: false, role: 'fx' },
      ],
      noteDensity: 0.65,
      rhythmSpacing: 0.5,
      chordComplexity: 0.75,
      swingAmount: 0.14,
      genreBoost: ['lofi'],
    },
  ];
}

function createHiphopTemplates(): StyleProfile[] {
  return [
    {
      template: 'hiphop_classic',
      trackCountRange: [6, 9],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'piano', weight: 0.8, required: true, role: 'harmony' },
        { type: 'percussion', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'lead', weight: 0.5, required: false, role: 'melody' },
        { type: 'strings', weight: 0.4, required: false, role: 'texture' },
        { type: 'fx', weight: 0.3, required: false, role: 'fx' },
      ],
      noteDensity: 0.65,
      rhythmSpacing: 0.45,
      chordComplexity: 0.5,
      swingAmount: 0.15,
      genreBoost: ['hiphop'],
    },
    {
      template: 'hiphop_trap',
      trackCountRange: [5, 7],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'sub_bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'synth_lead', weight: 0.7, required: true, role: 'melody' },
        { type: 'fx', weight: 0.5, required: false, role: 'fx' },
        { type: 'percussion', weight: 0.4, required: false, role: 'rhythm' },
      ],
      noteDensity: 0.5,
      rhythmSpacing: 0.35,
      chordComplexity: 0.3,
      swingAmount: 0.0,
      genreBoost: ['hiphop', 'edm'],
    },
    {
      template: 'hiphop_dirty',
      trackCountRange: [6, 8],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.8, required: true, role: 'rhythm' },
        { type: 'bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'synth', weight: 0.7, required: true, role: 'harmony' },
        { type: 'electric_guitar', weight: 0.5, required: false, role: 'harmony' },
        { type: 'strings', weight: 0.4, required: false, role: 'texture' },
        { type: 'lead', weight: 0.4, required: false, role: 'melody' },
      ],
      noteDensity: 0.75,
      rhythmSpacing: 0.3,
      chordComplexity: 0.7,
      swingAmount: 0.2,
      genreBoost: ['hiphop'],
    },
    {
      template: 'hiphop_full',
      trackCountRange: [8, 12],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'clap', weight: 0.5, required: false, role: 'rhythm' },
        { type: 'percussion', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'sub_bass', weight: 0.6, required: false, role: 'bass' },
        { type: 'piano', weight: 0.8, required: false, role: 'harmony' },
        { type: 'synth', weight: 0.7, required: false, role: 'harmony' },
        { type: 'guitar', weight: 0.5, required: false, role: 'harmony' },
        { type: 'strings', weight: 0.5, required: false, role: 'texture' },
        { type: 'lead', weight: 0.6, required: false, role: 'melody' },
        { type: 'fx', weight: 0.4, required: false, role: 'fx' },
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.4,
      chordComplexity: 0.6,
      swingAmount: 0.16,
      genreBoost: ['hiphop'],
    },
  ];
}

function createCinematicTemplates(): StyleProfile[] {
  return [
    {
      template: 'cinematic_epic',
      trackCountRange: [8, 14],
      instruments: [
        { type: 'kick', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.7, required: true, role: 'rhythm' },
        { type: 'percussion', weight: 0.8, required: true, role: 'rhythm' },
        { type: 'timpani', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'strings', weight: 0.95, required: true, role: 'harmony' },
        { type: 'piano', weight: 0.7, required: true, role: 'harmony' },
        { type: 'bass', weight: 0.8, required: true, role: 'bass' },
        { type: 'sub_bass', weight: 0.5, required: false, role: 'bass' },
        { type: 'brass', weight: 0.7, required: false, role: 'harmony' },
        { type: 'choir_pad', weight: 0.6, required: false, role: 'texture' },
        { type: 'lead', weight: 0.5, required: false, role: 'melody' },
        { type: 'violin', weight: 0.6, required: false, role: 'melody' },
        { type: 'cello', weight: 0.5, required: false, role: 'melody' },
        { type: 'fx', weight: 0.4, required: false, role: 'fx' },
        { type: 'riser', weight: 0.3, required: false, role: 'fx' },
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.6,
      chordComplexity: 0.9,
      swingAmount: 0.0,
      genreBoost: ['cinematic'],
    },
    {
      template: 'cinematic_emotional',
      trackCountRange: [6, 9],
      instruments: [
        { type: 'piano', weight: 0.9, required: true, role: 'harmony' },
        { type: 'strings', weight: 0.95, required: true, role: 'harmony' },
        { type: 'pads', weight: 0.85, required: true, role: 'harmony' },
        { type: 'bass', weight: 0.7, required: true, role: 'bass' },
        { type: 'ambient', weight: 0.5, required: false, role: 'texture' },
        { type: 'lead', weight: 0.5, required: false, role: 'melody' },
        { type: 'violin', weight: 0.6, required: false, role: 'melody' },
        { type: 'cello', weight: 0.4, required: false, role: 'melody' },
        { type: 'fx', weight: 0.2, required: false, role: 'fx' },
      ],
      noteDensity: 0.4,
      rhythmSpacing: 0.8,
      chordComplexity: 0.8,
      swingAmount: 0.0,
      genreBoost: ['cinematic'],
    },
    {
      template: 'cinematic_minimal',
      trackCountRange: [4, 6],
      instruments: [
        { type: 'piano', weight: 0.9, required: true, role: 'harmony' },
        { type: 'strings', weight: 0.8, required: true, role: 'harmony' },
        { type: 'ambient', weight: 0.7, required: true, role: 'texture' },
        { type: 'bass', weight: 0.5, required: false, role: 'bass' },
        { type: 'pads', weight: 0.6, required: false, role: 'harmony' },
        { type: 'lead', weight: 0.3, required: false, role: 'melody' },
      ],
      noteDensity: 0.25,
      rhythmSpacing: 1.0,
      chordComplexity: 0.4,
      swingAmount: 0.0,
      genreBoost: ['cinematic', 'ambient'],
    },
    {
      template: 'cinematic_full',
      trackCountRange: [10, 15],
      instruments: [
        { type: 'kick', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.7, required: true, role: 'rhythm' },
        { type: 'percussion', weight: 0.8, required: true, role: 'rhythm' },
        { type: 'timpani', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.85, required: true, role: 'bass' },
        { type: 'upright_bass', weight: 0.4, required: false, role: 'bass' },
        { type: 'piano', weight: 0.75, required: true, role: 'harmony' },
        { type: 'strings', weight: 0.95, required: true, role: 'harmony' },
        { type: 'brass', weight: 0.7, required: false, role: 'harmony' },
        { type: 'pads', weight: 0.6, required: false, role: 'harmony' },
        { type: 'choir_pad', weight: 0.5, required: false, role: 'texture' },
        { type: 'violin', weight: 0.7, required: false, role: 'melody' },
        { type: 'cello', weight: 0.5, required: false, role: 'melody' },
        { type: 'flute', weight: 0.4, required: false, role: 'melody' },
        { type: 'lead', weight: 0.5, required: false, role: 'melody' },
        { type: 'fx', weight: 0.4, required: false, role: 'fx' },
        { type: 'riser', weight: 0.4, required: false, role: 'fx' },
        { type: 'reverse_hit', weight: 0.3, required: false, role: 'fx' },
      ],
      noteDensity: 0.75,
      rhythmSpacing: 0.5,
      chordComplexity: 0.85,
      swingAmount: 0.0,
      genreBoost: ['cinematic'],
    },
  ];
}

function createEdmTemplates(): StyleProfile[] {
  return [
    {
      template: 'edm_progressive',
      trackCountRange: [6, 10],
      instruments: [
        { type: 'kick', weight: 1.0, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.7, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'clap', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'synth_bass', weight: 0.6, required: false, role: 'bass' },
        { type: 'pads', weight: 0.85, required: true, role: 'harmony' },
        { type: 'synth', weight: 0.7, required: false, role: 'harmony' },
        { type: 'synth_lead', weight: 0.7, required: false, role: 'melody' },
        { type: 'fx', weight: 0.5, required: false, role: 'fx' },
        { type: 'riser', weight: 0.6, required: false, role: 'fx' },
        { type: 'impact', weight: 0.5, required: false, role: 'fx' },
      ],
      noteDensity: 0.6,
      rhythmSpacing: 0.3,
      chordComplexity: 0.5,
      swingAmount: 0.0,
      genreBoost: ['edm'],
    },
    {
      template: 'edm_house',
      trackCountRange: [6, 9],
      instruments: [
        { type: 'kick', weight: 1.0, required: true, role: 'rhythm' },
        { type: 'clap', weight: 0.8, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'percussion', weight: 0.5, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'sub_bass', weight: 0.7, required: false, role: 'bass' },
        { type: 'electric_piano', weight: 0.7, required: false, role: 'harmony' },
        { type: 'pads', weight: 0.8, required: true, role: 'harmony' },
        { type: 'synth_lead', weight: 0.6, required: false, role: 'melody' },
        { type: 'pluck', weight: 0.5, required: false, role: 'melody' },
        { type: 'fx', weight: 0.4, required: false, role: 'fx' },
        { type: 'riser', weight: 0.4, required: false, role: 'fx' },
      ],
      noteDensity: 0.65,
      rhythmSpacing: 0.25,
      chordComplexity: 0.4,
      swingAmount: 0.0,
      genreBoost: ['edm'],
    },
    {
      template: 'edm_dubstep',
      trackCountRange: [6, 8],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.7, required: true, role: 'rhythm' },
        { type: 'synth_bass', weight: 0.95, required: true, role: 'bass' },
        { type: 'synth', weight: 0.8, required: true, role: 'harmony' },
        { type: 'noise', weight: 0.5, required: false, role: 'fx' },
        { type: 'impact', weight: 0.6, required: false, role: 'fx' },
        { type: 'fx', weight: 0.5, required: false, role: 'fx' },
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.2,
      chordComplexity: 0.3,
      swingAmount: 0.0,
      genreBoost: ['edm'],
    },
    {
      template: 'edm_full',
      trackCountRange: [8, 12],
      instruments: [
        { type: 'kick', weight: 1.0, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.7, required: true, role: 'rhythm' },
        { type: 'clap', weight: 0.7, required: false, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'percussion', weight: 0.5, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'sub_bass', weight: 0.7, required: false, role: 'bass' },
        { type: 'synth_bass', weight: 0.6, required: false, role: 'bass' },
        { type: 'pads', weight: 0.85, required: true, role: 'harmony' },
        { type: 'synth', weight: 0.7, required: false, role: 'harmony' },
        { type: 'synth_lead', weight: 0.7, required: false, role: 'melody' },
        { type: 'pluck', weight: 0.5, required: false, role: 'melody' },
        { type: 'fx', weight: 0.5, required: false, role: 'fx' },
        { type: 'riser', weight: 0.6, required: false, role: 'fx' },
        { type: 'impact', weight: 0.5, required: false, role: 'fx' },
        { type: 'noise', weight: 0.3, required: false, role: 'fx' },
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.25,
      chordComplexity: 0.5,
      swingAmount: 0.0,
      genreBoost: ['edm'],
    },
  ];
}

function createJazzTemplates(): StyleProfile[] {
  return [
    {
      template: 'jazz_standard',
      trackCountRange: [5, 8],
      instruments: [
        { type: 'kick', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'snare', weight: 0.5, required: false, role: 'rhythm' },
        { type: 'hihat', weight: 0.5, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.95, required: true, role: 'bass' },
        { type: 'upright_bass', weight: 0.7, required: false, role: 'bass' },
        { type: 'piano', weight: 0.9, required: true, role: 'harmony' },
        { type: 'guitar', weight: 0.6, required: false, role: 'harmony' },
        { type: 'lead', weight: 0.5, required: false, role: 'melody' },
        { type: 'saxophone', weight: 0.7, required: false, role: 'melody' },
        { type: 'trumpet', weight: 0.5, required: false, role: 'melody' },
      ],
      noteDensity: 0.6,
      rhythmSpacing: 0.5,
      chordComplexity: 0.9,
      swingAmount: 0.2,
      genreBoost: ['jazz'],
    },
    {
      template: 'jazz_modal',
      trackCountRange: [5, 7],
      instruments: [
        { type: 'bass', weight: 0.95, required: true, role: 'bass' },
        { type: 'upright_bass', weight: 0.6, required: false, role: 'bass' },
        { type: 'piano', weight: 0.9, required: true, role: 'harmony' },
        { type: 'organ', weight: 0.6, required: false, role: 'harmony' },
        { type: 'saxophone', weight: 0.8, required: false, role: 'melody' },
        { type: 'trumpet', weight: 0.6, required: false, role: 'melody' },
        { type: 'lead', weight: 0.4, required: false, role: 'melody' },
        { type: 'pads', weight: 0.3, required: false, role: 'texture' },
      ],
      noteDensity: 0.5,
      rhythmSpacing: 0.6,
      chordComplexity: 0.95,
      swingAmount: 0.18,
      genreBoost: ['jazz'],
    },
    {
      template: 'jazz_full',
      trackCountRange: [7, 10],
      instruments: [
        { type: 'kick', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'snare', weight: 0.5, required: false, role: 'rhythm' },
        { type: 'hihat', weight: 0.5, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.9, required: true, role: 'bass' },
        { type: 'upright_bass', weight: 0.7, required: false, role: 'bass' },
        { type: 'piano', weight: 0.95, required: true, role: 'harmony' },
        { type: 'guitar', weight: 0.6, required: false, role: 'harmony' },
        { type: 'organ', weight: 0.5, required: false, role: 'harmony' },
        { type: 'saxophone', weight: 0.8, required: false, role: 'melody' },
        { type: 'trumpet', weight: 0.6, required: false, role: 'melody' },
        { type: 'lead', weight: 0.4, required: false, role: 'melody' },
        { type: 'strings', weight: 0.3, required: false, role: 'texture' },
      ],
      noteDensity: 0.65,
      rhythmSpacing: 0.45,
      chordComplexity: 0.9,
      swingAmount: 0.2,
      genreBoost: ['jazz'],
    },
  ];
}

function createRockTemplates(): StyleProfile[] {
  return [
    {
      template: 'rock_classic',
      trackCountRange: [5, 7],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'bass', weight: 0.95, required: true, role: 'bass' },
        { type: 'electric_guitar', weight: 0.9, required: true, role: 'harmony' },
        { type: 'lead', weight: 0.5, required: false, role: 'melody' },
        { type: 'piano', weight: 0.4, required: false, role: 'harmony' },
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.3,
      chordComplexity: 0.4,
      swingAmount: 0.02,
      genreBoost: ['rock'],
    },
    {
      template: 'rock_full',
      trackCountRange: [6, 9],
      instruments: [
        { type: 'kick', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.95, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'percussion', weight: 0.4, required: false, role: 'rhythm' },
        { type: 'bass', weight: 0.95, required: true, role: 'bass' },
        { type: 'electric_guitar', weight: 0.9, required: true, role: 'harmony' },
        { type: 'acoustic_guitar', weight: 0.5, required: false, role: 'harmony' },
        { type: 'piano', weight: 0.5, required: false, role: 'harmony' },
        { type: 'organ', weight: 0.3, required: false, role: 'harmony' },
        { type: 'lead', weight: 0.6, required: false, role: 'melody' },
        { type: 'strings', weight: 0.3, required: false, role: 'texture' },
        { type: 'fx', weight: 0.2, required: false, role: 'fx' },
      ],
      noteDensity: 0.8,
      rhythmSpacing: 0.25,
      chordComplexity: 0.5,
      swingAmount: 0.03,
      genreBoost: ['rock'],
    },
  ];
}

function createAmbientTemplates(): StyleProfile[] {
  return [
    {
      template: 'ambient_atmospheric',
      trackCountRange: [5, 8],
      instruments: [
        { type: 'pads', weight: 0.95, required: true, role: 'harmony' },
        { type: 'ambient', weight: 0.9, required: true, role: 'texture' },
        { type: 'strings', weight: 0.7, required: false, role: 'harmony' },
        { type: 'bass', weight: 0.4, required: false, role: 'bass' },
        { type: 'synth', weight: 0.6, required: false, role: 'harmony' },
        { type: 'ambient_pad', weight: 0.5, required: false, role: 'texture' },
        { type: 'lead', weight: 0.3, required: false, role: 'melody' },
        { type: 'fx', weight: 0.4, required: false, role: 'fx' },
      ],
      noteDensity: 0.2,
      rhythmSpacing: 1.0,
      chordComplexity: 0.6,
      swingAmount: 0.0,
      genreBoost: ['ambient'],
    },
    {
      template: 'ambient_drone',
      trackCountRange: [4, 6],
      instruments: [
        { type: 'pads', weight: 0.95, required: true, role: 'harmony' },
        { type: 'ambient', weight: 0.95, required: true, role: 'texture' },
        { type: 'bass', weight: 0.5, required: false, role: 'bass' },
        { type: 'sub_bass', weight: 0.4, required: false, role: 'bass' },
        { type: 'synth', weight: 0.5, required: false, role: 'harmony' },
        { type: 'fx', weight: 0.3, required: false, role: 'fx' },
      ],
      noteDensity: 0.1,
      rhythmSpacing: 1.0,
      chordComplexity: 0.3,
      swingAmount: 0.0,
      genreBoost: ['ambient'],
    },
    {
      template: 'ambient_full',
      trackCountRange: [6, 10],
      instruments: [
        { type: 'pads', weight: 0.95, required: true, role: 'harmony' },
        { type: 'ambient', weight: 0.9, required: true, role: 'texture' },
        { type: 'strings', weight: 0.7, required: false, role: 'harmony' },
        { type: 'bass', weight: 0.5, required: false, role: 'bass' },
        { type: 'piano', weight: 0.6, required: false, role: 'harmony' },
        { type: 'synth', weight: 0.6, required: false, role: 'harmony' },
        { type: 'ambient_pad', weight: 0.6, required: false, role: 'texture' },
        { type: 'flute', weight: 0.4, required: false, role: 'melody' },
        { type: 'violin', weight: 0.4, required: false, role: 'melody' },
        { type: 'lead', weight: 0.3, required: false, role: 'melody' },
        { type: 'fx', weight: 0.4, required: false, role: 'fx' },
        { type: 'riser', weight: 0.2, required: false, role: 'fx' },
      ],
      noteDensity: 0.25,
      rhythmSpacing: 0.9,
      chordComplexity: 0.6,
      swingAmount: 0.0,
      genreBoost: ['ambient'],
    },
  ];
}

function createBollywoodTemplates(): StyleProfile[] {
  return [
    {
      template: 'bollywood_classic',
      trackCountRange: [6, 10],
      instruments: [
        { type: 'kick', weight: 0.8, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.6, required: false, role: 'rhythm' },
        { type: 'hihat', weight: 0.7, required: false, role: 'rhythm' },
        { type: 'percussion', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'bass', weight: 0.8, required: true, role: 'bass' },
        { type: 'harmonium', weight: 0.7, required: false, role: 'harmony' },
        { type: 'piano', weight: 0.7, required: false, role: 'harmony' },
        { type: 'strings', weight: 0.7, required: false, role: 'harmony' },
        { type: 'sitar', weight: 0.5, required: false, role: 'melody' },
        { type: 'bansuri', weight: 0.6, required: false, role: 'melody' },
        { type: 'violin', weight: 0.5, required: false, role: 'melody' },
        { type: 'tanpura', weight: 0.4, required: false, role: 'texture' },
        { type: 'lead', weight: 0.3, required: false, role: 'melody' },
      ],
      noteDensity: 0.6,
      rhythmSpacing: 0.4,
      chordComplexity: 0.7,
      swingAmount: 0.04,
      genreBoost: ['bollywood'],
    },
    {
      template: 'bollywood_full',
      trackCountRange: [8, 13],
      instruments: [
        { type: 'kick', weight: 0.85, required: true, role: 'rhythm' },
        { type: 'snare', weight: 0.7, required: true, role: 'rhythm' },
        { type: 'hihat', weight: 0.7, required: false, role: 'rhythm' },
        { type: 'clap', weight: 0.5, required: false, role: 'rhythm' },
        { type: 'percussion', weight: 0.9, required: true, role: 'rhythm' },
        { type: 'bass', weight: 0.85, required: true, role: 'bass' },
        { type: 'sub_bass', weight: 0.5, required: false, role: 'bass' },
        { type: 'piano', weight: 0.8, required: true, role: 'harmony' },
        { type: 'harmonium', weight: 0.7, required: false, role: 'harmony' },
        { type: 'strings', weight: 0.8, required: false, role: 'harmony' },
        { type: 'guitar', weight: 0.5, required: false, role: 'harmony' },
        { type: 'sitar', weight: 0.6, required: false, role: 'melody' },
        { type: 'bansuri', weight: 0.7, required: false, role: 'melody' },
        { type: 'shehnai', weight: 0.4, required: false, role: 'melody' },
        { type: 'violin', weight: 0.6, required: false, role: 'melody' },
        { type: 'tanpura', weight: 0.5, required: false, role: 'texture' },
        { type: 'fx', weight: 0.3, required: false, role: 'fx' },
        { type: 'riser', weight: 0.3, required: false, role: 'fx' },
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.35,
      chordComplexity: 0.75,
      swingAmount: 0.05,
      genreBoost: ['bollywood'],
    },
  ];
}

export const TEMPLATE_MAP: MusicTemplate[] = [
  'lofi_jazzy', 'lofi_minimal', 'lofi_ambient', 'lofi_boom_bap', 'lofi_full',
  'hiphop_classic', 'hiphop_trap', 'hiphop_dirty', 'hiphop_full',
  'cinematic_epic', 'cinematic_emotional', 'cinematic_minimal', 'cinematic_full',
  'edm_progressive', 'edm_house', 'edm_dubstep', 'edm_full',
  'jazz_standard', 'jazz_modal', 'jazz_full',
  'rock_classic', 'rock_full',
  'ambient_atmospheric', 'ambient_drone', 'ambient_full',
  'bollywood_classic', 'bollywood_full',
];

const DEFAULT_STYLE_PROFILE: StyleProfile = {
  template: 'lofi_jazzy',
  trackCountRange: [5, 7],
  instruments: [
    { type: 'drums', weight: 0.95, required: true, role: 'rhythm' },
    { type: 'bass', weight: 0.9, required: true, role: 'bass' },
    { type: 'piano', weight: 0.85, required: true, role: 'harmony' },
  ],
  noteDensity: 0.6,
  rhythmSpacing: 0.5,
  chordComplexity: 0.8,
  swingAmount: 0.12,
  genreBoost: ['lofi'],
};

export const STYLE_PROFILES: readonly StyleProfile[] = [
  ...createLofiTemplates(),
  ...createHiphopTemplates(),
  ...createCinematicTemplates(),
  ...createEdmTemplates(),
  ...createJazzTemplates(),
  ...createRockTemplates(),
  ...createAmbientTemplates(),
  ...createBollywoodTemplates(),
];

const FIRST_PROFILE = STYLE_PROFILES[0] ?? DEFAULT_STYLE_PROFILE;

export function getTemplateForStyle(style: MusicTemplate): StyleProfile {
  for (const p of STYLE_PROFILES) {
    if (p.template === style) return p;
  }
  return DEFAULT_STYLE_PROFILE;
}

export function getTemplatesForGenre(genre: string): StyleProfile[] {
  const prefix = genre === 'lofi' ? 'lofi'
    : genre === 'cinematic' ? 'cinematic'
    : genre === 'hiphop' ? 'hiphop'
    : genre === 'edm' ? 'edm'
    : genre === 'jazz' ? 'jazz'
    : genre === 'rock' ? 'rock'
    : genre === 'ambient' ? 'ambient'
    : genre === 'bollywood' || genre === 'punjabi' ? 'bollywood'
    : 'lofi';

  return STYLE_PROFILES.filter(p => p.template.startsWith(prefix));
}

export function pickTemplateForGenre(genre: string, seed: string): StyleProfile {
  const templates = getTemplatesForGenre(genre);
  if (templates.length === 0) {
    return DEFAULT_STYLE_PROFILE;
  }
  const index = Math.floor(deterministicRange(`${seed}:template`, 0, templates.length - 0.001));
  return templates[index] ?? DEFAULT_STYLE_PROFILE;
}

export function seededShuffle<T>(arr: readonly T[], seed: string): T[] {
  if (arr.length <= 1) return [...arr];

  const copy: (T | undefined)[] = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(deterministicUnit(`${seed}:shuffle:${i}`) * (i + 1));
    const temp = copy[i];
    if (temp !== undefined && copy[j] !== undefined) {
      copy[i] = copy[j];
      copy[j] = temp;
    }
  }
  return copy.filter((x): x is T => x !== undefined);
}

export function selectInstruments(
  profile: StyleProfile,
  projectId: string
): { type: TrackType; included: boolean }[] {
  const seed = projectId;

  const required: string[] = [];
  const weighted: { type: string; weight: number }[] = [];

  for (const inst of profile.instruments) {
    if (inst.required) {
      required.push(inst.type);
    } else {
      weighted.push({ type: inst.type, weight: inst.weight });
    }
  }

  const trackCountRange = profile.trackCountRange;
  const targetCount = Math.floor(
    deterministicRange(`${seed}:trackCount`, trackCountRange[0], trackCountRange[1] + 0.999)
  );
  const remainingSlots = Math.max(0, targetCount - required.length);

  const shuffledWeighted = seededShuffle(weighted, `${seed}:weighted`);
  const selectedWeighted: string[] = [];

  for (let i = 0; i < shuffledWeighted.length && selectedWeighted.length < remainingSlots; i++) {
    const item = shuffledWeighted[i];
    if (item) {
      const include = deterministicUnit(`${seed}:include:${item.type}`) < item.weight;
      if (include) {
        selectedWeighted.push(item.type);
      }
    }
  }

  const finalInstruments = [...required, ...selectedWeighted];

  return finalInstruments.map(type => ({ type: type as TrackType, included: true }));
}

export function ensureRoleCoverage(
  instruments: { type: TrackType; included: boolean }[]
): { type: TrackType; included: boolean }[] {
  const types = new Set(instruments.filter(i => i.included).map(i => i.type));

  const hasDrum = Array.from(types).some(t =>
    t === 'drums' || t === 'kick' || t === 'snare' || t === 'percussion'
  );
  const hasBass = Array.from(types).some(t =>
    t === 'bass' || t === 'sub_bass' || t === 'synth_bass'
  );
  const hasHarmony = Array.from(types).some(t =>
    t === 'piano' || t === 'pads' || t === 'synth' || t === 'electric_piano'
  );

  const result = [...instruments];

  if (!hasHarmony) {
    const harmonyTypes: TrackType[] = ['piano', 'pads', 'synth'];
    for (const h of harmonyTypes) {
      if (!types.has(h)) {
        result.push({ type: h as TrackType, included: true });
        break;
      }
    }
  }

  if (!hasBass) {
    result.push({ type: 'bass' as TrackType, included: true });
  }

  if (!hasDrum) {
    result.push({ type: 'drums' as TrackType, included: true });
  }

  return result;
}
