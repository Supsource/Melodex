import type { TrackType } from '../common/types';
import { deterministicRange, deterministicUnit } from './grooveHumanizer';

export type MusicTemplate = 
  | 'lofi_jazzy'
  | 'lofi_minimal'
  | 'lofi_ambient'
  | 'lofi_boom_bap'
  | 'hiphop_classic'
  | 'hiphop_trap'
  | 'hiphop_dirty'
  | 'cinematic_epic'
  | 'cinematic_emotional'
  | 'cinematic_minimal';

export interface InstrumentWeight {
  type: TrackType;
  weight: number;
  required: boolean;
}

export interface StyleProfile {
  template: MusicTemplate;
  trackCountRange: [min: number, max: number];
  instruments: InstrumentWeight[];
  noteDensity: number;
  rhythmSpacing: number;
  chordComplexity: number;
  swingAmount: number;
}

function createLofiTemplates(): StyleProfile[] {
  return [
    {
      template: 'lofi_jazzy',
      trackCountRange: [5, 7],
      instruments: [
        { type: 'drums', weight: 0.95, required: true },
        { type: 'bass', weight: 0.9, required: true },
        { type: 'piano', weight: 0.85, required: true },
        { type: 'electric_piano', weight: 0.7, required: false },
        { type: 'guitar', weight: 0.6, required: false },
        { type: 'strings', weight: 0.5, required: false },
        { type: 'ambient', weight: 0.3, required: false }
      ],
      noteDensity: 0.6,
      rhythmSpacing: 0.5,
      chordComplexity: 0.8,
      swingAmount: 0.12
    },
    {
      template: 'lofi_minimal',
      trackCountRange: [3, 4],
      instruments: [
        { type: 'drums', weight: 0.8, required: true },
        { type: 'bass', weight: 0.7, required: true },
        { type: 'pads', weight: 0.9, required: true },
        { type: 'ambient', weight: 0.4, required: false }
      ],
      noteDensity: 0.3,
      rhythmSpacing: 0.75,
      chordComplexity: 0.4,
      swingAmount: 0.05
    },
    {
      template: 'lofi_ambient',
      trackCountRange: [2, 3],
      instruments: [
        { type: 'pads', weight: 0.95, required: true },
        { type: 'ambient', weight: 0.9, required: true },
        { type: 'synth', weight: 0.4, required: false }
      ],
      noteDensity: 0.2,
      rhythmSpacing: 1.0,
      chordComplexity: 0.5,
      swingAmount: 0.02
    },
    {
      template: 'lofi_boom_bap',
      trackCountRange: [4, 5],
      instruments: [
        { type: 'drums', weight: 0.95, required: true },
        { type: 'bass', weight: 0.95, required: true },
        { type: 'piano', weight: 0.8, required: true },
        { type: 'lead', weight: 0.5, required: false },
        { type: 'fx', weight: 0.4, required: false }
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.4,
      chordComplexity: 0.6,
      swingAmount: 0.18
    }
  ];
}

function createHiphopTemplates(): StyleProfile[] {
  return [
    {
      template: 'hiphop_classic',
      trackCountRange: [4, 6],
      instruments: [
        { type: 'drums', weight: 0.95, required: true },
        { type: 'bass', weight: 0.9, required: true },
        { type: 'piano', weight: 0.8, required: true },
        { type: 'lead', weight: 0.5, required: false },
        { type: 'percussion', weight: 0.6, required: false },
        { type: 'fx', weight: 0.3, required: false }
      ],
      noteDensity: 0.65,
      rhythmSpacing: 0.45,
      chordComplexity: 0.5,
      swingAmount: 0.15
    },
    {
      template: 'hiphop_trap',
      trackCountRange: [3, 5],
      instruments: [
        { type: 'drums', weight: 0.95, required: true },
        { type: 'sub_bass', weight: 0.9, required: true },
        { type: 'synth_lead', weight: 0.7, required: true },
        { type: 'fx', weight: 0.5, required: false }
      ],
      noteDensity: 0.5,
      rhythmSpacing: 0.35,
      chordComplexity: 0.3,
      swingAmount: 0.0
    },
    {
      template: 'hiphop_dirty',
      trackCountRange: [4, 6],
      instruments: [
        { type: 'drums', weight: 0.95, required: true },
        { type: 'bass', weight: 0.9, required: true },
        { type: 'synth', weight: 0.7, required: true },
        { type: 'guitar', weight: 0.5, required: false },
        { type: 'strings', weight: 0.4, required: false }
      ],
      noteDensity: 0.75,
      rhythmSpacing: 0.3,
      chordComplexity: 0.7,
      swingAmount: 0.2
    }
  ];
}

function createCinematicTemplates(): StyleProfile[] {
  return [
    {
      template: 'cinematic_epic',
      trackCountRange: [5, 8],
      instruments: [
        { type: 'drums', weight: 0.9, required: true },
        { type: 'percussion', weight: 0.8, required: true },
        { type: 'strings', weight: 0.95, required: true },
        { type: 'piano', weight: 0.7, required: true },
        { type: 'bass', weight: 0.8, required: true },
        { type: 'choir_pad', weight: 0.6, required: false },
        { type: 'lead', weight: 0.5, required: false },
        { type: 'fx', weight: 0.4, required: false }
      ],
      noteDensity: 0.7,
      rhythmSpacing: 0.6,
      chordComplexity: 0.9,
      swingAmount: 0.0
    },
    {
      template: 'cinematic_emotional',
      trackCountRange: [4, 6],
      instruments: [
        { type: 'piano', weight: 0.9, required: true },
        { type: 'strings', weight: 0.95, required: true },
        { type: 'pads', weight: 0.85, required: true },
        { type: 'bass', weight: 0.7, required: false },
        { type: 'lead', weight: 0.5, required: false }
      ],
      noteDensity: 0.4,
      rhythmSpacing: 0.8,
      chordComplexity: 0.8,
      swingAmount: 0.0
    },
    {
      template: 'cinematic_minimal',
      trackCountRange: [3, 4],
      instruments: [
        { type: 'piano', weight: 0.9, required: true },
        { type: 'strings', weight: 0.8, required: true },
        { type: 'ambient', weight: 0.7, required: true },
        { type: 'bass', weight: 0.5, required: false }
      ],
      noteDensity: 0.25,
      rhythmSpacing: 1.0,
      chordComplexity: 0.4,
      swingAmount: 0.0
    }
  ];
}

export const TEMPLATE_MAP: MusicTemplate[] = [
  'lofi_jazzy',
  'lofi_minimal',
  'lofi_ambient',
  'lofi_boom_bap',
  'hiphop_classic',
  'hiphop_trap',
  'hiphop_dirty',
  'cinematic_epic',
  'cinematic_emotional',
  'cinematic_minimal'
];

const DEFAULT_STYLE_PROFILE: StyleProfile = {
  template: 'lofi_jazzy',
  trackCountRange: [5, 7],
  instruments: [
    { type: 'drums', weight: 0.95, required: true },
    { type: 'bass', weight: 0.9, required: true },
    { type: 'piano', weight: 0.85, required: true }
  ],
  noteDensity: 0.6,
  rhythmSpacing: 0.5,
  chordComplexity: 0.8,
  swingAmount: 0.12
};

export const STYLE_PROFILES: readonly StyleProfile[] = [
  ...createLofiTemplates(),
  ...createHiphopTemplates(),
  ...createCinematicTemplates()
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
    : genre === 'jazz' || genre === 'rock' || genre === 'ambient' ? genre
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
  
  const required: TrackType[] = [];
  const weighted: { type: TrackType; weight: number }[] = [];
  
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
  const selectedWeighted: TrackType[] = [];
  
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
  
  return finalInstruments.map(type => ({ type, included: true }));
}

export function ensureRoleCoverage(
  instruments: { type: TrackType; included: boolean }[]
): { type: TrackType; included: boolean }[] {
  const types = new Set(instruments.filter(i => i.included).map(i => i.type));
  
  const hasDrum = Array.from(types).some(t => 
    t === 'drums' || t === 'kick' || t === 'percussion'
  );
  const hasBass = Array.from(types).some(t => 
    t === 'bass' || t === 'sub_bass'
  );
  const hasHarmony = Array.from(types).some(t => 
    t === 'piano' || t === 'pads' || t === 'synth'
  );
  
  const result = [...instruments];
  
  if (!hasHarmony) {
    const harmonyTypes: TrackType[] = ['piano', 'pads', 'synth'];
    for (const h of harmonyTypes) {
      if (!types.has(h)) {
        result.push({ type: h, included: true });
        break;
      }
    }
  }
  
  if (!hasBass) {
    result.push({ type: 'bass', included: true });
  }
  
  if (!hasDrum) {
    result.push({ type: 'drums', included: true });
  }
  
  return result;
}