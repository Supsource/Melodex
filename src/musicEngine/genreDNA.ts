export type ExtendedSection = string;

export interface DrumGrooveDNA {
  kickPatterns: Record<ExtendedSection, number[][]>;
  snarePatterns: Record<ExtendedSection, number[][]>;
  hatPatterns: Record<ExtendedSection, number[][]>;
  percussionPatterns?: Record<ExtendedSection, number[][]>;
  ghostNotePatterns?: Record<ExtendedSection, number[][]>;
  hatDensity: Record<ExtendedSection, number>;
  feel: 'straight' | 'swung' | 'half-time' | 'double-time' | 'shuffle';
  swingRange: [number, number];
  fillProbability: number;
  fillStyle: 'roll' | 'crash' | 'syncopated' | 'build-up' | 'tom-run';
}

export interface BassDNAStyle {
  patterns: number[][];
  octaveRange: [number, number];
  rootResolution: 'direct' | 'approach' | 'passing' | 'walking';
  rhythmicFeel: 'eighth' | 'quarter' | 'syncopated' | 'half-note' | 'sixteenth';
  passingToneDensity: number;
}

export interface HarmonicRhythmDNA {
  chordHoldBars: number[][];
  useSecondaryDominants: boolean;
  useBorrowedChords: boolean;
  useModalMixture: boolean;
  modulationProbability: number;
  chordExtensionsPreference: 'none' | 'sevenths' | 'extended' | 'alterations';
  voicingDensity: 'sparse' | 'medium' | 'dense';
  voiceLeadSmoothness: number;
}

export interface MelodyDNAStyle {
  phraseLengthBars: number;
  motifRepetition: number;
  contourPreference: 'ascending' | 'descending' | 'arch' | 'wave' | 'jagged';
  syncopationLevel: number;
  ornamentation: 'none' | 'light' | 'moderate' | 'heavy';
  intervalPreference: 'stepwise' | 'mixed' | 'leaping';
  callResponseRatio: number;
}

export interface InstrumentationDNA {
  rolePools: Record<string, string[]>;
  minTracks: number;
  maxTracks: number;
  layerPriorities: Record<string, number>;
  frequencySlots: Record<string, { min: number; max: number }>;
}

export interface ArrangementDNA {
  sections: Array<{
    section: ExtendedSection;
    minBars: number;
    maxBars: number;
    weight: number;
    energyTarget: number;
    tensionTarget: number;
    densityTarget: number;
  }>;
  introEnergyArc: number[];
  verseEnergyArc: number[];
  chorusEnergyArc: number[];
  bridgeEnergyArc: number[];
  outroEnergyArc: number[];
  transitionTypes: Record<string, Array<'fill' | 'riser' | 'break' | 'silence' | 'impact' | 'build-up'>>;
}

export interface GenreDNA {
  id: string;
  name: string;
  description: string;
  bpmRange: [number, number];
  drum: DrumGrooveDNA;
  bass: BassDNAStyle;
  harmonic: HarmonicRhythmDNA;
  melody: MelodyDNAStyle;
  instrumentation: InstrumentationDNA;
  arrangement: ArrangementDNA;
}

function makeSectionPattern<T>(defaults: T): Record<ExtendedSection, T> {
  return {
    intro: defaults,
    verse: defaults,
    chorus: defaults,
    bridge: defaults,
    outro: defaults,
    build: defaults,
    break: defaults,
    preChorus: defaults,
    drop: defaults,
    interlude: defaults
  };
}

const LOFI_KICK: Record<ExtendedSection, number[][]> = {
  intro: [[], [0], [0, 2.5], [0, 1.5]],
  verse: [[0, 2.5], [0, 1.5, 2.75], [0, 2, 3], [0, 1.75, 2.75], [0, 2.5, 3.5]],
  chorus: [[0, 2.5], [0, 1.5, 2.5], [0, 1.5, 2.5, 3.25], [0, 0.75, 2, 3], [0, 0.5, 1.5, 2.5, 3.5]],
  bridge: [[0], [0, 2], [0, 2.5], [0, 1.5]],
  outro: [[0], [0, 2.5], [0, 2], [0, 1.5, 2.5]],
  build: [[0], [0, 2.5], [0, 1.5, 2.5], [0, 0.75, 1.5, 2.5, 3.25]],
  break: [[0], [0, 2.5], [0, 2]],
  preChorus: [[0, 2.5], [0, 1.5, 2.5], [0, 0.75, 2, 3]],
  drop: [[0, 1.5, 2.5, 3.25], [0, 0.5, 1.5, 2.5, 3.5]],
  interlude: [[0], [0, 2.5], [0, 2]]
};

const LOFI_SNARE: Record<ExtendedSection, number[][]> = {
  intro: [[], [], []],
  verse: [[2], [1.5, 3], [2, 3.5], [1.5, 2.5, 3.5]],
  chorus: [[2], [1.5, 3], [2, 3.5], [1.5, 2.5, 3.5], [0.75, 2, 3.5]],
  bridge: [[2], [1.5, 3], [2, 3.5]],
  outro: [[2], [], []],
  build: [[2], [1.5, 3], [1.5, 2.5, 3.5]],
  break: [[2], [1.5, 3]],
  preChorus: [[2], [1.5, 3], [1.5, 2.5, 3.5]],
  drop: [[1.5, 3], [1.5, 2.5, 3.5], [1, 2.5, 3.5]],
  interlude: [[2], [], [1.5]]
};

const LOFI_HAT: Record<ExtendedSection, number[][]> = {
  intro: [[0, 1, 2, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]],
  verse: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.5, 1, 2, 2.5, 3], [0, 0.75, 1.5, 2.25, 3]],
  chorus: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]],
  bridge: [[0, 2], [0, 0.5, 1.5, 2, 3, 3.5]],
  outro: [[0, 1, 2, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]],
  build: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]],
  break: [[0, 2], [0, 1, 2, 3]],
  preChorus: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]],
  drop: [[0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]],
  interlude: [[0, 2], [0, 1, 2, 3]]
};

export const GENRE_DNA: Record<string, GenreDNA> = {
  lofi: {
    id: 'lofi',
    name: 'Lo-fi Hip Hop',
    description: 'Relaxed, dusty beats with jazzy chords and warm textures',
    bpmRange: [70, 95],
    drum: {
      kickPatterns: LOFI_KICK,
      snarePatterns: LOFI_SNARE,
      hatPatterns: LOFI_HAT,
      ghostNotePatterns: {
        intro: [[], [], []],
        verse: [[], [1.75, 3.25], [0.75, 1.75, 3.25, 3.75]],
        chorus: [[1.75, 3.25], [0.75, 1.75, 3.25], [0.375, 1.25, 2.375, 3.125]],
        bridge: [[], [1.75, 3.25]],
        outro: [[], []],
        build: [[1.75, 3.25], [0.75, 1.75, 3.25]],
        break: [[], [1.75]],
        preChorus: [[1.75, 3.25], [0.75, 1.75]],
        drop: [[0.75, 1.75, 3.25], [0.375, 1.25, 2.375]],
        interlude: [[], [1.75]]
      },
      hatDensity: { intro: 8, verse: 8, chorus: 16, bridge: 4, outro: 8, build: 16, break: 4, preChorus: 12, drop: 16, interlude: 4 },
      feel: 'swung',
      swingRange: [0.08, 0.18],
      fillProbability: 0.3,
      fillStyle: 'roll'
    },
    bass: {
      patterns: [[0, 1.75, 2.75], [0, 2.5], [0, 1.5, 2.5], [0, 2, 2.75], [0, 1.75, 2.75, 3.5]],
      octaveRange: [28, 48],
      rootResolution: 'approach',
      rhythmicFeel: 'syncopated',
      passingToneDensity: 0.3
    },
    harmonic: {
      chordHoldBars: [[1, 1, 1, 1], [2, 2], [1, 2, 1], [1.5, 1.5, 1]],
      useSecondaryDominants: true,
      useBorrowedChords: true,
      useModalMixture: false,
      modulationProbability: 0.05,
      chordExtensionsPreference: 'sevenths',
      voicingDensity: 'medium',
      voiceLeadSmoothness: 0.7
    },
    melody: {
      phraseLengthBars: 2,
      motifRepetition: 0.5,
      contourPreference: 'arch',
      syncopationLevel: 0.4,
      ornamentation: 'light',
      intervalPreference: 'mixed',
      callResponseRatio: 0.4
    },
    instrumentation: {
      rolePools: {
        rhythm: ['drums', 'percussion'],
        bass: ['bass', 'sub_bass', 'synth_bass'],
        harmony: ['piano', 'electric_piano', 'pads', 'guitar', 'strings', 'organ'],
        melody: ['lead', 'pluck', 'violin', 'flute'],
        texture: ['ambient', 'pads', 'strings', 'fx'],
        fx: ['fx', 'riser', 'impact']
      },
      minTracks: 6,
      maxTracks: 12,
      layerPriorities: { rhythm: 0, bass: 1, harmony: 2, melody: 3, texture: 4, fx: 5 },
      frequencySlots: {
        sub: { min: 20, max: 80 },
        low: { min: 80, max: 250 },
        lowMid: { min: 250, max: 500 },
        mid: { min: 500, max: 2000 },
        highMid: { min: 2000, max: 6000 },
        high: { min: 6000, max: 20000 }
      }
    },
    arrangement: {
      sections: [
        { section: 'intro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.25, tensionTarget: 0.2, densityTarget: 0.2 },
        { section: 'verse', minBars: 8, maxBars: 16, weight: 3, energyTarget: 0.55, tensionTarget: 0.4, densityTarget: 0.5 },
        { section: 'preChorus', minBars: 4, maxBars: 8, weight: 2, energyTarget: 0.75, tensionTarget: 0.7, densityTarget: 0.65 },
        { section: 'chorus', minBars: 8, maxBars: 16, weight: 3, energyTarget: 1.0, tensionTarget: 0.5, densityTarget: 0.9 },
        { section: 'bridge', minBars: 4, maxBars: 8, weight: 1.5, energyTarget: 0.55, tensionTarget: 0.6, densityTarget: 0.5 },
        { section: 'outro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.2, tensionTarget: 0.1, densityTarget: 0.15 }
      ],
      introEnergyArc: [0.1, 0.15, 0.2, 0.25],
      verseEnergyArc: [0.4, 0.5, 0.55, 0.6],
      chorusEnergyArc: [0.85, 1.0, 0.95, 0.9],
      bridgeEnergyArc: [0.6, 0.55, 0.5, 0.55],
      outroEnergyArc: [0.25, 0.2, 0.15, 0.1],
      transitionTypes: {
        'intro→verse': ['fill', 'silence'],
        'verse→preChorus': ['fill', 'riser'],
        'preChorus→chorus': ['build-up', 'impact'],
        'chorus→verse': ['break', 'silence'],
        'verse→chorus': ['fill', 'riser', 'build-up'],
        'chorus→bridge': ['break', 'silence'],
        'bridge→chorus': ['build-up', 'riser', 'impact'],
        'chorus→outro': ['break', 'silence']
      }
    }
  },

  hiphop: {
    id: 'hiphop',
    name: 'Hip Hop',
    description: 'Punchy drums, heavy bass, urban rhythmic feel',
    bpmRange: [80, 105],
    drum: {
      kickPatterns: makeSectionPattern([[0, 1.5, 2.75], [0, 2.5], [0, 1.5, 3], [0, 2.5, 3.5], [0, 1.75, 2.75, 3.5]]),
      snarePatterns: makeSectionPattern([[1, 3], [1, 2.75, 3], [1, 3.25], [1.5, 3]]),
      hatPatterns: makeSectionPattern([
        [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
        [0, 0.5, 1.5, 2, 3, 3.5],
        [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]
      ]),
      percussionPatterns: makeSectionPattern([[0.5, 1.5, 2.5, 3.5], [0.75, 1.75, 2.75, 3.75]]),
      hatDensity: { intro: 8, verse: 8, chorus: 16, bridge: 4, outro: 4, build: 16, break: 4, preChorus: 12, drop: 16, interlude: 4 },
      feel: 'straight',
      swingRange: [0.02, 0.08],
      fillProbability: 0.4,
      fillStyle: 'syncopated'
    },
    bass: {
      patterns: [[0, 1.5, 2.75], [0, 2.5], [0, 2.5, 3.75], [0, 1.5, 3]],
      octaveRange: [24, 48],
      rootResolution: 'direct',
      rhythmicFeel: 'quarter',
      passingToneDensity: 0.15
    },
    harmonic: {
      chordHoldBars: [[2, 2], [1, 1, 1, 1], [1, 2, 1], [4]],
      useSecondaryDominants: true,
      useBorrowedChords: true,
      useModalMixture: true,
      modulationProbability: 0.1,
      chordExtensionsPreference: 'none',
      voicingDensity: 'medium',
      voiceLeadSmoothness: 0.5
    },
    melody: {
      phraseLengthBars: 4,
      motifRepetition: 0.7,
      contourPreference: 'ascending',
      syncopationLevel: 0.6,
      ornamentation: 'light',
      intervalPreference: 'stepwise',
      callResponseRatio: 0.6
    },
    instrumentation: {
      rolePools: {
        rhythm: ['drums', 'percussion'],
        bass: ['bass', 'sub_bass'],
        harmony: ['piano', 'electric_piano', 'pads', 'guitar'],
        melody: ['lead', 'pluck', 'synth_lead', 'electric_guitar'],
        texture: ['pads', 'strings', 'ambient'],
        fx: ['fx', 'riser', 'impact']
      },
      minTracks: 6,
      maxTracks: 12,
      layerPriorities: { rhythm: 0, bass: 1, harmony: 2, melody: 3, texture: 4, fx: 5 },
      frequencySlots: {
        sub: { min: 20, max: 80 },
        low: { min: 80, max: 250 },
        lowMid: { min: 250, max: 500 },
        mid: { min: 500, max: 2000 },
        highMid: { min: 2000, max: 6000 },
        high: { min: 6000, max: 20000 }
      }
    },
    arrangement: {
      sections: [
        { section: 'intro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.3, tensionTarget: 0.2, densityTarget: 0.25 },
        { section: 'verse', minBars: 8, maxBars: 16, weight: 3, energyTarget: 0.6, tensionTarget: 0.4, densityTarget: 0.55 },
        { section: 'preChorus', minBars: 4, maxBars: 8, weight: 2, energyTarget: 0.8, tensionTarget: 0.75, densityTarget: 0.7 },
        { section: 'chorus', minBars: 8, maxBars: 16, weight: 3, energyTarget: 1.0, tensionTarget: 0.5, densityTarget: 0.95 },
        { section: 'bridge', minBars: 4, maxBars: 8, weight: 1.5, energyTarget: 0.6, tensionTarget: 0.65, densityTarget: 0.5 },
        { section: 'outro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.25, tensionTarget: 0.1, densityTarget: 0.2 }
      ],
      introEnergyArc: [0.15, 0.2, 0.25, 0.3],
      verseEnergyArc: [0.45, 0.55, 0.6, 0.65],
      chorusEnergyArc: [0.9, 1.0, 0.95, 0.85],
      bridgeEnergyArc: [0.65, 0.6, 0.55, 0.6],
      outroEnergyArc: [0.3, 0.25, 0.2, 0.15],
      transitionTypes: {
        'intro→verse': ['fill', 'silence'],
        'verse→preChorus': ['fill', 'riser', 'build-up'],
        'preChorus→chorus': ['impact', 'build-up'],
        'chorus→verse': ['break', 'silence'],
        'verse→chorus': ['fill', 'riser', 'build-up'],
        'chorus→bridge': ['break', 'silence'],
        'bridge→chorus': ['build-up', 'riser', 'impact'],
        'chorus→outro': ['break', 'silence']
      }
    }
  },

  cinematic: {
    id: 'cinematic',
    name: 'Cinematic / Orchestral',
    description: 'Epic orchestral arrangements with dramatic dynamics',
    bpmRange: [60, 100],
    drum: {
      kickPatterns: makeSectionPattern([[0, 2], [0], [0, 2.5], [0, 1.5, 2.5]]),
      snarePatterns: makeSectionPattern([[1, 3], [2], [1, 2, 3], [1.5, 3]]),
      hatPatterns: makeSectionPattern([[0, 1, 2, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]]),
      percussionPatterns: makeSectionPattern([
        [0, 1, 2, 3],
        [0.5, 1.5, 2.5, 3.5],
        [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75]
      ]),
      hatDensity: { intro: 4, verse: 4, chorus: 8, bridge: 2, outro: 2, build: 8, break: 2, preChorus: 6, drop: 8, interlude: 2 },
      feel: 'straight',
      swingRange: [0, 0.04],
      fillProbability: 0.5,
      fillStyle: 'tom-run'
    },
    bass: {
      patterns: [[0, 2], [0, 3], [0, 1.5, 2.5], [0, 2.5, 3.5]],
      octaveRange: [24, 48],
      rootResolution: 'direct',
      rhythmicFeel: 'half-note',
      passingToneDensity: 0.2
    },
    harmonic: {
      chordHoldBars: [[2, 2], [4], [1, 1, 1, 1], [2, 1, 1]],
      useSecondaryDominants: true,
      useBorrowedChords: true,
      useModalMixture: true,
      modulationProbability: 0.2,
      chordExtensionsPreference: 'sevenths',
      voicingDensity: 'dense',
      voiceLeadSmoothness: 0.8
    },
    melody: {
      phraseLengthBars: 4,
      motifRepetition: 0.4,
      contourPreference: 'ascending',
      syncopationLevel: 0.15,
      ornamentation: 'moderate',
      intervalPreference: 'leaping',
      callResponseRatio: 0.5
    },
    instrumentation: {
      rolePools: {
        rhythm: ['drums', 'percussion', 'timpani'],
        bass: ['bass', 'sub_bass', 'upright_bass'],
        harmony: ['strings', 'piano', 'brass', 'choir_pad'],
        melody: ['lead', 'violin', 'cello', 'flute', 'brass'],
        texture: ['ambient', 'pads', 'strings', 'fx'],
        fx: ['fx', 'riser', 'impact', 'reverse_hit']
      },
      minTracks: 8,
      maxTracks: 15,
      layerPriorities: { rhythm: 0, bass: 1, harmony: 2, melody: 3, texture: 4, fx: 5 },
      frequencySlots: {
        sub: { min: 20, max: 80 },
        low: { min: 80, max: 250 },
        lowMid: { min: 250, max: 500 },
        mid: { min: 500, max: 2000 },
        highMid: { min: 2000, max: 6000 },
        high: { min: 6000, max: 20000 }
      }
    },
    arrangement: {
      sections: [
        { section: 'intro', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.2, tensionTarget: 0.3, densityTarget: 0.2 },
        { section: 'verse', minBars: 8, maxBars: 12, weight: 2, energyTarget: 0.5, tensionTarget: 0.5, densityTarget: 0.5 },
        { section: 'preChorus', minBars: 4, maxBars: 8, weight: 2, energyTarget: 0.7, tensionTarget: 0.8, densityTarget: 0.65 },
        { section: 'chorus', minBars: 8, maxBars: 16, weight: 3, energyTarget: 1.0, tensionTarget: 0.6, densityTarget: 0.9 },
        { section: 'bridge', minBars: 4, maxBars: 8, weight: 1.5, energyTarget: 0.45, tensionTarget: 0.7, densityTarget: 0.4 },
        { section: 'outro', minBars: 8, maxBars: 12, weight: 2, energyTarget: 0.15, tensionTarget: 0.1, densityTarget: 0.1 }
      ],
      introEnergyArc: [0.1, 0.12, 0.15, 0.2],
      verseEnergyArc: [0.35, 0.45, 0.5, 0.55],
      chorusEnergyArc: [0.85, 1.0, 0.95, 0.8],
      bridgeEnergyArc: [0.5, 0.45, 0.4, 0.45],
      outroEnergyArc: [0.2, 0.15, 0.1, 0.05],
      transitionTypes: {
        'intro→verse': ['riser', 'silence'],
        'verse→preChorus': ['build-up', 'riser'],
        'preChorus→chorus': ['build-up', 'impact', 'riser'],
        'chorus→verse': ['break', 'silence'],
        'verse→chorus': ['build-up', 'riser', 'impact'],
        'chorus→bridge': ['break', 'silence'],
        'bridge→chorus': ['build-up', 'riser', 'impact'],
        'chorus→outro': ['break', 'silence']
      }
    }
  },

  edm: {
    id: 'edm',
    name: 'Electronic Dance Music',
    description: 'Energetic four-on-the-floor with build-ups and drops',
    bpmRange: [120, 140],
    drum: {
      kickPatterns: makeSectionPattern([[0, 1, 2, 3], [0, 2], [0, 1, 2, 3, 3.5], [0, 1, 2.5, 3.5]]),
      snarePatterns: makeSectionPattern([[1, 3], [1.5, 3.5], [1, 2.5, 3.5]]),
      hatPatterns: makeSectionPattern([
        [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
        [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]
      ]),
      percussionPatterns: makeSectionPattern([[0.5, 1.5, 2.5, 3.5], [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75]]),
      hatDensity: { intro: 8, verse: 8, chorus: 16, bridge: 4, outro: 4, build: 16, break: 2, preChorus: 12, drop: 16, interlude: 4 },
      feel: 'straight',
      swingRange: [0, 0.04],
      fillProbability: 0.45,
      fillStyle: 'build-up'
    },
    bass: {
      patterns: [[0, 1, 2, 3], [0, 1.5, 2.5, 3.5], [0, 2, 3]],
      octaveRange: [24, 48],
      rootResolution: 'direct',
      rhythmicFeel: 'quarter',
      passingToneDensity: 0.1
    },
    harmonic: {
      chordHoldBars: [[2, 2], [4], [1, 1, 1, 1], [1, 2, 1]],
      useSecondaryDominants: false,
      useBorrowedChords: true,
      useModalMixture: true,
      modulationProbability: 0.15,
      chordExtensionsPreference: 'none',
      voicingDensity: 'dense',
      voiceLeadSmoothness: 0.4
    },
    melody: {
      phraseLengthBars: 4,
      motifRepetition: 0.6,
      contourPreference: 'ascending',
      syncopationLevel: 0.3,
      ornamentation: 'light',
      intervalPreference: 'stepwise',
      callResponseRatio: 0.3
    },
    instrumentation: {
      rolePools: {
        rhythm: ['drums', 'percussion'],
        bass: ['bass', 'sub_bass', 'synth_bass'],
        harmony: ['pads', 'synth', 'electric_piano'],
        melody: ['lead', 'synth_lead', 'pluck'],
        texture: ['pads', 'ambient'],
        fx: ['fx', 'riser', 'impact', 'noise']
      },
      minTracks: 6,
      maxTracks: 12,
      layerPriorities: { rhythm: 0, bass: 1, harmony: 2, melody: 3, texture: 4, fx: 5 },
      frequencySlots: {
        sub: { min: 20, max: 80 },
        low: { min: 80, max: 250 },
        lowMid: { min: 250, max: 500 },
        mid: { min: 500, max: 2000 },
        highMid: { min: 2000, max: 6000 },
        high: { min: 6000, max: 20000 }
      }
    },
    arrangement: {
      sections: [
        { section: 'intro', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.2, tensionTarget: 0.2, densityTarget: 0.2 },
        { section: 'build', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.6, tensionTarget: 0.85, densityTarget: 0.5 },
        { section: 'drop', minBars: 8, maxBars: 16, weight: 3, energyTarget: 1.0, tensionTarget: 0.3, densityTarget: 0.95 },
        { section: 'break', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.25, tensionTarget: 0.1, densityTarget: 0.15 },
        { section: 'build', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.7, tensionTarget: 0.85, densityTarget: 0.5 },
        { section: 'drop', minBars: 8, maxBars: 16, weight: 3, energyTarget: 1.0, tensionTarget: 0.3, densityTarget: 0.95 },
        { section: 'outro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.15, tensionTarget: 0.1, densityTarget: 0.1 }
      ],
      introEnergyArc: [0.1, 0.12, 0.15, 0.2],
      verseEnergyArc: [0.3, 0.4, 0.5, 0.6],
      chorusEnergyArc: [0.9, 1.0, 0.95, 0.85],
      bridgeEnergyArc: [0.6, 0.55, 0.5, 0.55],
      outroEnergyArc: [0.2, 0.15, 0.1, 0.05],
      transitionTypes: {
        'intro→build': ['silence', 'riser'],
        'build→drop': ['impact', 'build-up'],
        'drop→break': ['break', 'silence'],
        'break→build': ['riser', 'build-up'],
        'build→drop2': ['impact', 'build-up'],
        'drop→outro': ['break', 'silence']
      }
    }
  },

  jazz: {
    id: 'jazz',
    name: 'Jazz',
    description: 'Swinging, sophisticated harmonies with improvisational feel',
    bpmRange: [100, 180],
    drum: {
      kickPatterns: makeSectionPattern([[0, 3], [0, 2.5], [0, 1.5, 3], [0, 2, 3.5]]),
      snarePatterns: makeSectionPattern([[2], [1.5, 2.5], [2, 3.5], [1, 2, 3]]),
      hatPatterns: makeSectionPattern([[0, 1, 2, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]]),
      hatDensity: { intro: 4, verse: 8, chorus: 8, bridge: 4, outro: 4, build: 8, break: 2, preChorus: 6, drop: 8, interlude: 4 },
      feel: 'swung',
      swingRange: [0.12, 0.22],
      fillProbability: 0.5,
      fillStyle: 'syncopated'
    },
    bass: {
      patterns: [[0, 1, 2, 3], [0, 1.5, 2.5, 3.5], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]],
      octaveRange: [28, 48],
      rootResolution: 'walking',
      rhythmicFeel: 'quarter',
      passingToneDensity: 0.6
    },
    harmonic: {
      chordHoldBars: [[2, 2], [1, 1, 1, 1], [1.5, 1.5, 1], [0.5, 0.5, 1, 2]],
      useSecondaryDominants: true,
      useBorrowedChords: true,
      useModalMixture: true,
      modulationProbability: 0.25,
      chordExtensionsPreference: 'extended',
      voicingDensity: 'medium',
      voiceLeadSmoothness: 0.9
    },
    melody: {
      phraseLengthBars: 2,
      motifRepetition: 0.3,
      contourPreference: 'wave',
      syncopationLevel: 0.7,
      ornamentation: 'heavy',
      intervalPreference: 'mixed',
      callResponseRatio: 0.7
    },
    instrumentation: {
      rolePools: {
        rhythm: ['drums'],
        bass: ['bass', 'upright_bass'],
        harmony: ['piano', 'guitar', 'organ'],
        melody: ['lead', 'saxophone', 'trumpet', 'violin'],
        texture: ['pads', 'strings'],
        fx: []
      },
      minTracks: 4,
      maxTracks: 9,
      layerPriorities: { rhythm: 0, bass: 1, harmony: 2, melody: 3, texture: 4, fx: 5 },
      frequencySlots: {
        sub: { min: 20, max: 80 },
        low: { min: 80, max: 250 },
        lowMid: { min: 250, max: 500 },
        mid: { min: 500, max: 2000 },
        highMid: { min: 2000, max: 6000 },
        high: { min: 6000, max: 20000 }
      }
    },
    arrangement: {
      sections: [
        { section: 'intro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.3, tensionTarget: 0.2, densityTarget: 0.3 },
        { section: 'verse', minBars: 12, maxBars: 24, weight: 3, energyTarget: 0.6, tensionTarget: 0.4, densityTarget: 0.55 },
        { section: 'chorus', minBars: 12, maxBars: 24, weight: 3, energyTarget: 0.9, tensionTarget: 0.5, densityTarget: 0.85 },
        { section: 'bridge', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.5, tensionTarget: 0.6, densityTarget: 0.5 },
        { section: 'chorus', minBars: 12, maxBars: 24, weight: 3, energyTarget: 0.95, tensionTarget: 0.4, densityTarget: 0.9 },
        { section: 'outro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.2, tensionTarget: 0.1, densityTarget: 0.2 }
      ],
      introEnergyArc: [0.2, 0.25, 0.3, 0.35],
      verseEnergyArc: [0.45, 0.55, 0.6, 0.65],
      chorusEnergyArc: [0.8, 0.9, 0.95, 0.85],
      bridgeEnergyArc: [0.65, 0.6, 0.5, 0.55],
      outroEnergyArc: [0.3, 0.25, 0.2, 0.15],
      transitionTypes: {
        'intro→verse': ['fill', 'silence'],
        'verse→chorus': ['fill', 'build-up'],
        'chorus→bridge': ['break', 'silence'],
        'bridge→chorus': ['fill', 'build-up', 'riser'],
        'chorus→outro': ['break', 'silence']
      }
    }
  },

  rock: {
    id: 'rock',
    name: 'Rock',
    description: 'Driving drums, distorted guitars, high energy',
    bpmRange: [100, 160],
    drum: {
      kickPatterns: makeSectionPattern([[0, 2], [0, 1, 2, 3], [0, 1.5, 2.5, 3.5], [0, 2, 3]]),
      snarePatterns: makeSectionPattern([[1, 3], [1, 2.5, 3], [1, 3.5]]),
      hatPatterns: makeSectionPattern([[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]]),
      percussionPatterns: makeSectionPattern([[0.5, 1.5, 2.5, 3.5]]),
      hatDensity: { intro: 4, verse: 8, chorus: 8, bridge: 4, outro: 4, build: 8, break: 2, preChorus: 8, drop: 8, interlude: 4 },
      feel: 'straight',
      swingRange: [0, 0.04],
      fillProbability: 0.35,
      fillStyle: 'roll'
    },
    bass: {
      patterns: [[0, 2], [0, 1.5, 2.5, 3.5], [0, 1, 2, 3], [0, 2, 3.5]],
      octaveRange: [28, 48],
      rootResolution: 'direct',
      rhythmicFeel: 'eighth',
      passingToneDensity: 0.2
    },
    harmonic: {
      chordHoldBars: [[2, 2], [1, 1, 1, 1], [4]],
      useSecondaryDominants: false,
      useBorrowedChords: true,
      useModalMixture: false,
      modulationProbability: 0.05,
      chordExtensionsPreference: 'none',
      voicingDensity: 'sparse',
      voiceLeadSmoothness: 0.3
    },
    melody: {
      phraseLengthBars: 4,
      motifRepetition: 0.6,
      contourPreference: 'ascending',
      syncopationLevel: 0.3,
      ornamentation: 'light',
      intervalPreference: 'mixed',
      callResponseRatio: 0.4
    },
    instrumentation: {
      rolePools: {
        rhythm: ['drums'],
        bass: ['bass'],
        harmony: ['guitar', 'electric_guitar', 'piano'],
        melody: ['lead', 'electric_guitar'],
        texture: ['pads', 'strings'],
        fx: ['fx']
      },
      minTracks: 4,
      maxTracks: 8,
      layerPriorities: { rhythm: 0, bass: 1, harmony: 2, melody: 3, texture: 4, fx: 5 },
      frequencySlots: {
        sub: { min: 20, max: 80 },
        low: { min: 80, max: 250 },
        lowMid: { min: 250, max: 500 },
        mid: { min: 500, max: 2000 },
        highMid: { min: 2000, max: 6000 },
        high: { min: 6000, max: 20000 }
      }
    },
    arrangement: {
      sections: [
        { section: 'intro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.35, tensionTarget: 0.2, densityTarget: 0.35 },
        { section: 'verse', minBars: 8, maxBars: 12, weight: 2, energyTarget: 0.65, tensionTarget: 0.4, densityTarget: 0.6 },
        { section: 'chorus', minBars: 8, maxBars: 8, weight: 3, energyTarget: 1.0, tensionTarget: 0.5, densityTarget: 0.95 },
        { section: 'bridge', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.55, tensionTarget: 0.6, densityTarget: 0.5 },
        { section: 'chorus', minBars: 8, maxBars: 16, weight: 3, energyTarget: 1.0, tensionTarget: 0.4, densityTarget: 0.95 },
        { section: 'outro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.3, tensionTarget: 0.1, densityTarget: 0.25 }
      ],
      introEnergyArc: [0.2, 0.25, 0.3, 0.35],
      verseEnergyArc: [0.5, 0.6, 0.65, 0.7],
      chorusEnergyArc: [0.9, 1.0, 0.95, 0.9],
      bridgeEnergyArc: [0.6, 0.55, 0.5, 0.55],
      outroEnergyArc: [0.35, 0.3, 0.25, 0.2],
      transitionTypes: {
        'intro→verse': ['fill', 'silence'],
        'verse→chorus': ['fill', 'build-up'],
        'chorus→bridge': ['break', 'silence'],
        'bridge→chorus': ['fill', 'build-up'],
        'chorus→outro': ['break', 'silence']
      }
    }
  },

  ambient: {
    id: 'ambient',
    name: 'Ambient',
    description: 'Atmospheric, evolving soundscapes with slow harmonic movement',
    bpmRange: [60, 80],
    drum: {
      kickPatterns: makeSectionPattern([[0, 2], [0], [0, 2.5, 3.5], [0, 3]]),
      snarePatterns: makeSectionPattern([[], [2], [2], []]),
      hatPatterns: makeSectionPattern([[0, 2], [0, 1, 2, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]]),
      percussionPatterns: makeSectionPattern([[0.5, 2.5], [0.5, 1.5, 2.5, 3.5]]),
      hatDensity: { intro: 2, verse: 4, chorus: 4, bridge: 2, outro: 2, build: 4, break: 1, preChorus: 4, drop: 4, interlude: 2 },
      feel: 'straight',
      swingRange: [0, 0.03],
      fillProbability: 0.1,
      fillStyle: 'roll'
    },
    bass: {
      patterns: [[0, 2], [0, 4], [0, 2.5]],
      octaveRange: [24, 48],
      rootResolution: 'direct',
      rhythmicFeel: 'half-note',
      passingToneDensity: 0.1
    },
    harmonic: {
      chordHoldBars: [[4], [2, 2], [1, 1, 1, 1]],
      useSecondaryDominants: false,
      useBorrowedChords: true,
      useModalMixture: true,
      modulationProbability: 0.1,
      chordExtensionsPreference: 'extended',
      voicingDensity: 'dense',
      voiceLeadSmoothness: 0.9
    },
    melody: {
      phraseLengthBars: 4,
      motifRepetition: 0.3,
      contourPreference: 'wave',
      syncopationLevel: 0.1,
      ornamentation: 'light',
      intervalPreference: 'stepwise',
      callResponseRatio: 0.2
    },
    instrumentation: {
      rolePools: {
        rhythm: ['drums', 'percussion'],
        bass: ['bass', 'sub_bass'],
        harmony: ['pads', 'strings', 'piano', 'synth'],
        melody: ['lead', 'flute', 'cello', 'violin'],
        texture: ['ambient', 'pads', 'strings', 'fx'],
        fx: ['fx', 'riser', 'impact', 'noise']
      },
      minTracks: 6,
      maxTracks: 12,
      layerPriorities: { rhythm: 0, bass: 1, harmony: 2, melody: 3, texture: 4, fx: 5 },
      frequencySlots: {
        sub: { min: 20, max: 80 },
        low: { min: 80, max: 250 },
        lowMid: { min: 250, max: 500 },
        mid: { min: 500, max: 2000 },
        highMid: { min: 2000, max: 6000 },
        high: { min: 6000, max: 20000 }
      }
    },
    arrangement: {
      sections: [
        { section: 'intro', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.15, tensionTarget: 0.2, densityTarget: 0.15 },
        { section: 'verse', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.4, tensionTarget: 0.4, densityTarget: 0.4 },
        { section: 'chorus', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.7, tensionTarget: 0.5, densityTarget: 0.7 },
        { section: 'bridge', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.45, tensionTarget: 0.6, densityTarget: 0.4 },
        { section: 'chorus', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.75, tensionTarget: 0.4, densityTarget: 0.7 },
        { section: 'outro', minBars: 8, maxBars: 16, weight: 2, energyTarget: 0.1, tensionTarget: 0.1, densityTarget: 0.1 }
      ],
      introEnergyArc: [0.08, 0.1, 0.12, 0.15],
      verseEnergyArc: [0.3, 0.35, 0.4, 0.45],
      chorusEnergyArc: [0.6, 0.7, 0.75, 0.65],
      bridgeEnergyArc: [0.5, 0.45, 0.4, 0.45],
      outroEnergyArc: [0.15, 0.12, 0.1, 0.08],
      transitionTypes: {
        'intro→verse': ['silence', 'riser'],
        'verse→chorus': ['riser', 'build-up'],
        'chorus→bridge': ['break', 'silence'],
        'bridge→chorus': ['riser', 'build-up'],
        'chorus→outro': ['break', 'silence']
      }
    }
  },

  bollywood: {
    id: 'bollywood',
    name: 'Bollywood',
    description: 'Vibrant Indian film music with rich melodies and percussion',
    bpmRange: [90, 130],
    drum: {
      kickPatterns: makeSectionPattern([[0, 2], [0, 1.5, 2.5], [0, 1.5, 2.5, 3.5], [0, 2.5, 3.5]]),
      snarePatterns: makeSectionPattern([[1, 3], [1.5, 3], [1.5, 2.5, 3.5]]),
      hatPatterns: makeSectionPattern([
        [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
        [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]
      ]),
      percussionPatterns: makeSectionPattern([
        [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5],
        [0.5, 1.5, 2.5, 3.5],
        [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75]
      ]),
      hatDensity: { intro: 4, verse: 8, chorus: 12, bridge: 4, outro: 4, build: 12, break: 2, preChorus: 8, drop: 16, interlude: 4 },
      feel: 'straight',
      swingRange: [0.02, 0.06],
      fillProbability: 0.3,
      fillStyle: 'roll'
    },
    bass: {
      patterns: [[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5], [0, 0.75, 1.5, 2.25, 3, 3.5], [0, 2, 3]],
      octaveRange: [28, 48],
      rootResolution: 'approach',
      rhythmicFeel: 'eighth',
      passingToneDensity: 0.25
    },
    harmonic: {
      chordHoldBars: [[1, 1, 1, 1], [2, 2], [1, 2, 1], [1.5, 1.5, 1]],
      useSecondaryDominants: true,
      useBorrowedChords: true,
      useModalMixture: true,
      modulationProbability: 0.15,
      chordExtensionsPreference: 'sevenths',
      voicingDensity: 'medium',
      voiceLeadSmoothness: 0.7
    },
    melody: {
      phraseLengthBars: 2,
      motifRepetition: 0.7,
      contourPreference: 'ascending',
      syncopationLevel: 0.3,
      ornamentation: 'moderate',
      intervalPreference: 'mixed',
      callResponseRatio: 0.5
    },
    instrumentation: {
      rolePools: {
        rhythm: ['drums', 'percussion'],
        bass: ['bass', 'sub_bass', 'harmonium'],
        harmony: ['piano', 'strings', 'guitar', 'harmonium'],
        melody: ['lead', 'bansuri', 'sitar', 'violin', 'shehnai'],
        texture: ['ambient', 'pads', 'strings', 'tanpura'],
        fx: ['fx', 'riser', 'impact']
      },
      minTracks: 6,
      maxTracks: 12,
      layerPriorities: { rhythm: 0, bass: 1, harmony: 2, melody: 3, texture: 4, fx: 5 },
      frequencySlots: {
        sub: { min: 20, max: 80 },
        low: { min: 80, max: 250 },
        lowMid: { min: 250, max: 500 },
        mid: { min: 500, max: 2000 },
        highMid: { min: 2000, max: 6000 },
        high: { min: 6000, max: 20000 }
      }
    },
    arrangement: {
      sections: [
        { section: 'intro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.25, tensionTarget: 0.2, densityTarget: 0.25 },
        { section: 'verse', minBars: 8, maxBars: 12, weight: 2, energyTarget: 0.55, tensionTarget: 0.4, densityTarget: 0.55 },
        { section: 'preChorus', minBars: 4, maxBars: 8, weight: 1.5, energyTarget: 0.75, tensionTarget: 0.7, densityTarget: 0.7 },
        { section: 'chorus', minBars: 8, maxBars: 16, weight: 3, energyTarget: 1.0, tensionTarget: 0.5, densityTarget: 0.9 },
        { section: 'bridge', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.5, tensionTarget: 0.55, densityTarget: 0.45 },
        { section: 'chorus', minBars: 8, maxBars: 16, weight: 3, energyTarget: 1.0, tensionTarget: 0.4, densityTarget: 0.95 },
        { section: 'outro', minBars: 4, maxBars: 8, weight: 1, energyTarget: 0.2, tensionTarget: 0.1, densityTarget: 0.2 }
      ],
      introEnergyArc: [0.15, 0.18, 0.22, 0.25],
      verseEnergyArc: [0.4, 0.5, 0.55, 0.6],
      chorusEnergyArc: [0.85, 1.0, 0.95, 0.85],
      bridgeEnergyArc: [0.55, 0.5, 0.45, 0.5],
      outroEnergyArc: [0.25, 0.2, 0.15, 0.1],
      transitionTypes: {
        'intro→verse': ['fill', 'silence'],
        'verse→preChorus': ['fill', 'riser'],
        'preChorus→chorus': ['build-up', 'impact'],
        'chorus→verse': ['break', 'silence'],
        'verse→chorus': ['fill', 'riser', 'build-up'],
        'chorus→bridge': ['break', 'silence'],
        'bridge→chorus': ['build-up', 'riser', 'impact'],
        'chorus→outro': ['break', 'silence']
      }
    }
  }
};

export function getGenreDNA(genreId: string): GenreDNA {
  return (GENRE_DNA[genreId] ?? GENRE_DNA.lofi) as GenreDNA;
}

export function getGenreIds(): string[] {
  return Object.keys(GENRE_DNA);
}
