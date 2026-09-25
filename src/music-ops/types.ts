import type { ArrangementSection, MidiNoteEvent, MusicProject, TrackRole, TrackType } from '../common/types';
import type { ExplicitClipContext } from '../common/musicalContext';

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
  | 'ONLY_CHANGE_TRACK'
  | 'ONLY_CHANGE_CLIPS';

export interface MusicalConstraint {
  type: MusicalConstraintType;
  trackId?: string;
  sectionId?: string;
  sectionType?: ArrangementSection;
  role?: TrackRole | 'melody' | 'bass' | 'harmony' | 'drums';
  barRange?: BarRange;
  clipIds?: string[];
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
  | 'modifyNotes'
  | 'addNotes'
  | 'removeNotes'
  | 'replaceNotes'
  | 'setInstrumentation'
  | 'addTrack'
  | 'removeTrack'
  | 'modifySection'
  | 'setTempo'
  | 'setKey'
  | 'generatePattern'
  | 'humanizeTiming'
  | 'changeDuration'
  | 'resizeClip';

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
  clipId?: string;
  tempo?: number;
  key?: string;
  sectionType?: ArrangementSection;
  barRange?: BarRange;
  notes?: MidiNoteEvent[];
  noteIds?: string[];
  durationScale?: number;
  timingHumanizeTicks?: number;
  explanation?: string;
  operationId?: string;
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
  id?: string;
  explanation: string;
  intent: string;
  scope: EditScope;
  constraints: MusicalConstraint[];
  changes: MusicalChangeSpec[];
  needsClarification?: boolean;
  clarificationQuestion?: string;
}

export interface AiOpProvenance {
  proposalId?: string;
  operationId?: string;
  source?: 'ai';
}

export type MusicalMutation = AiOpProvenance &
  (
    | {
        type: 'transpose';
        trackId: string;
        clipId?: string;
        barRange?: BarRange;
        semitones: number;
      }
    | {
        type: 'changeVelocity';
        trackId: string;
        clipId?: string;
        barRange?: BarRange;
        delta: number;
      }
    | {
        type: 'changeDensity';
        trackId: string;
        clipId?: string;
        barRange?: BarRange;
        mode: DensityIntent;
      }
    | {
        type: 'changeHarmony';
        trackId: string;
        clipId?: string;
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
        type: 'modifyNotes';
        trackId: string;
        clipId?: string;
        barRange?: BarRange;
        velocityDelta?: number;
        semitones?: number;
        durationScale?: number;
        timingHumanizeTicks?: number;
      }
    | {
        type: 'addNotes';
        trackId: string;
        clipId?: string;
        barRange?: BarRange;
        notes: MidiNoteEvent[];
      }
    | {
        type: 'removeNotes';
        trackId: string;
        clipId?: string;
        barRange?: BarRange;
        noteIds?: string[];
      }
    | {
        type: 'replaceNotes';
        trackId: string;
        clipId?: string;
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
    | {
        type: 'addTrack';
        trackId: string;
        name: string;
        trackType: TrackType;
        instrumentId?: string;
        role?: TrackRole;
      }
    | { type: 'setTempo'; bpm: number }
    | { type: 'setKey'; key: string }
    | {
        type: 'generatePattern';
        trackId: string;
        clipId?: string;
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
      }
    | {
        type: 'resizeClip';
        trackId: string;
        clipId?: string;
        barRange: BarRange;
      }
  );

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
  clipId?: string;
  barRange?: BarRange;
  proposalId?: string;
  operationId?: string;
  source?: 'ai';
}

export interface MusicalDiff {
  entries: MusicalDiffEntry[];
}

export interface AffectedEditRegions {
  trackIds: string[];
  sectionIds: string[];
  clipIds: string[];
  clipIdsAdded: string[];
  clipIdsRemoved: string[];
  clipIdsModified: string[];
  barRange: BarRange | null;
}

export interface EditPreview {
  proposal: MusicalEditProposal;
  proposalId: string;
  mutations: MusicalMutation[];
  proposedProject: MusicProject;
  diff: MusicalDiff;
  verification: ConstraintReport[];
  status: 'preview' | 'invalid' | 'stale' | 'clarification';
  compileError?: string;
  commitFailure?: string;
  rawPlannerJson?: unknown;
  baseFingerprint: string;
  affected: AffectedEditRegions;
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
  explicitClips?: ExplicitClipContext[];
  focusedSectionId?: string | null;
  playbackLoop?: { startBar: number; endBar: number } | null;
  playheadBar?: number;
  constraints: MusicalConstraint[];
  harmonyProgression?: string[];
  clipSummaries?: string[];
  occupancyBySection?: Record<string, Array<{
    trackId: string;
    name: string;
    type: TrackType;
    noteCount: number;
  }>>;
  sectionClipStats?: string[];
}
