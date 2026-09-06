import type { ArrangementSection, MidiNoteEvent, MusicProject, TrackRole, TrackType } from '../common/types';

/** Inclusive startBar, exclusive endBar — same convention as editPlan.BarRange. */
export interface BarRange {
  startBar: number;
  endBar: number;
}

export type MusicalConstraintType =
  | 'KEEP_TRACK'
  | 'KEEP_SECTION'
  | 'KEEP_NOTES'
  | 'KEEP_MELODY'
  | 'KEEP_BASS'
  | 'KEEP_HARMONY'
  | 'KEEP_RHYTHM'
  | 'KEEP_TEMPO'
  | 'KEEP_KEY'
  | 'KEEP_STRUCTURE'
  | 'ONLY_CHANGE_SECTION'
  | 'ONLY_CHANGE_BARS'
  | 'ONLY_CHANGE_TRACK';

export interface MusicalConstraint {
  type: MusicalConstraintType;
  trackId?: string;
  sectionId?: string;
  sectionType?: ArrangementSection;
  role?: TrackRole | 'melody' | 'bass' | 'harmony' | 'drums';
  barRange?: BarRange;
}

export interface EditScope {
  trackIds?: string[];
  roles?: string[];
  sectionIds?: string[];
  sectionTypes?: ArrangementSection[];
  barRange?: BarRange;
}

export type MusicalChangeKind =
  | 'changeHarmony'
  | 'changeDensity'
  | 'changeVelocity'
  | 'transpose'
  | 'addCounterMelody'
  | 'replaceNotes'
  | 'setInstrumentation'
  | 'addTrack'
  | 'removeTrack'
  | 'modifySection'
  | 'setTempo'
  | 'setKey'
  | 'generatePattern';

export type HarmonyIntent = 'darker' | 'brighter' | 'tenser' | 'simpler';
export type DensityIntent = 'busier' | 'sparser';
export type PatternType = 'arpeggiated' | 'block' | 'ostinato' | 'rhythmic';
export type PatternSubdivision = 'quarter' | '8th' | '16th';
export type PatternRole = 'accompaniment' | 'harmony' | 'rhythm';
export type PatternTargetMode = 'create' | 'reuse';

/** Shared planner fields (not all apply to every kind). */
export interface MusicalChangeFields {
  harmony?: HarmonyIntent;
  density?: DensityIntent;
  velocityDelta?: number;
  semitones?: number;
  instrumentId?: string;
  gmProgram?: number;
  trackType?: TrackType;
  trackName?: string;
  trackId?: string;
  tempo?: number;
  key?: string;
  sectionType?: ArrangementSection;
  barRange?: BarRange;
  notes?: MidiNoteEvent[];
  explanation?: string;
  patternType?: PatternType;
  subdivision?: PatternSubdivision;
  octave?: number;
  harmonySource?: 'project';
  role?: PatternRole;
}

export type GeneratePatternChangeSpec = MusicalChangeFields & {
  kind: 'generatePattern';
  targetMode?: PatternTargetMode;
};

export type OtherMusicalChangeSpec = MusicalChangeFields & {
  kind: Exclude<MusicalChangeKind, 'generatePattern'>;
};

/** Planner-facing change spec — not executable MIDI. */
export type MusicalChangeSpec = GeneratePatternChangeSpec | OtherMusicalChangeSpec;

/** Canonical planner contract. */
export interface MusicalEditProposal {
  explanation: string;
  intent: string;
  scope: EditScope;
  constraints: MusicalConstraint[];
  changes: MusicalChangeSpec[];
}

export type MusicalMutation =
  | {
      type: 'transpose';
      trackId: string;
      barRange?: BarRange;
      semitones: number;
    }
  | {
      type: 'changeVelocity';
      trackId: string;
      barRange?: BarRange;
      delta: number;
    }
  | {
      type: 'changeDensity';
      trackId: string;
      barRange?: BarRange;
      mode: DensityIntent;
    }
  | {
      type: 'changeHarmony';
      trackId: string;
      barRange?: BarRange;
      intent: HarmonyIntent;
    }
  | {
      type: 'addCounterMelody';
      sourceTrackId: string;
      barRange: BarRange;
      destTrackId?: string;
    }
  | {
      type: 'replaceNotes';
      trackId: string;
      barRange?: BarRange;
      notes: MidiNoteEvent[];
    }
  | {
      type: 'setInstrumentation';
      trackId: string;
      instrumentId?: string;
      gmProgram?: number;
    }
  | { type: 'removeTrack'; trackId: string }
  | { type: 'setTempo'; bpm: number }
  | { type: 'setKey'; key: string }
  | {
      type: 'generatePattern';
      trackId: string;
      createTrack?: {
        name: string;
        trackType: TrackType;
        instrumentId?: string;
        role: TrackRole;
      };
      barRange: BarRange;
      patternType: PatternType;
      subdivision: PatternSubdivision;
      octave: number;
      role: PatternRole;
    };

export type ConstraintStatus = 'PASSED' | 'FAILED' | 'WARNING';

export interface ConstraintReport {
  constraint: MusicalConstraint;
  status: ConstraintStatus;
  summary: string;
}

export type DiffPolarity = 'add' | 'remove' | 'change' | 'unchanged';
export type DiffKind =
  | 'notes'
  | 'voicing'
  | 'velocity'
  | 'density'
  | 'harmony'
  | 'instrument'
  | 'section'
  | 'tempo'
  | 'key'
  | 'track';

export interface MusicalDiffEntry {
  polarity: DiffPolarity;
  kind: DiffKind;
  summary: string;
  trackId?: string;
  sectionId?: string;
  barRange?: BarRange;
}

export interface MusicalDiff {
  entries: MusicalDiffEntry[];
}

export interface EditPreview {
  proposal: MusicalEditProposal;
  mutations: MusicalMutation[];
  proposedProject: MusicProject;
  diff: MusicalDiff;
  verification: ConstraintReport[];
  status: 'preview' | 'invalid';
  compileError?: string;
}

export interface EditContextTrack {
  id: string;
  name: string;
  type: TrackType;
  role: string;
  noteCount: number;
}

export interface EditContext {
  name: string;
  bpm: number;
  key: string;
  timeSignature: string;
  durationBars: number;
  arrangement: Array<{
    id: string;
    type: ArrangementSection;
    startBar: number;
    endBar: number;
    length: number;
  }>;
  tracks: EditContextTrack[];
  selectedTrackIds: string[];
  selectedClipIds: string[];
  constraints: MusicalConstraint[];
  harmonyProgression?: string[];
}
