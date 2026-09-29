import { barsToTicks, ticksToBars } from '../common/clips';
import { getTrackClips } from '../common/tracks';
import type {
  ArrangementSection,
  JsonValue,
  MidiNoteEvent,
  MusicAction,
  MusicProject,
  Section,
  Track,
  TrackType,
} from '../common/types';
import { PPQ } from '../common/types';
import { inferTrackRole, normalizeTrackType } from '../musicEngine/trackReference';


export type MusicalRelationship = 'match' | 'complement' | 'follow' | 'counter';

export type CheckStatus = 'PASS' | 'WARN' | 'FAIL';

export interface MusicalEditIntent {
  operation: 'add';
  instrument: string;
  trackType: TrackType;
  section?: ArrangementSection;
  sections?: ArrangementSection[];
  sectionId?: string;
  referenceTrack: string;
  referenceSection?: ArrangementSection;
  relationship: MusicalRelationship;
  preserveUnrelated: boolean;
}

export interface ExplicitHarmony {
  kind: 'explicit';
  source: 'musicPlan' | 'coreMusicIntent' | 'chordProgression';
  symbols: string[];
}

export interface ConstraintHarmony {
  kind: 'constraint';
  source: 'reference_midi';
  pitchClassesByBar: number[][];
  changeBars: number[];
}

export interface NoneHarmony {
  kind: 'none';
}

export type ResolvedHarmony = ExplicitHarmony | ConstraintHarmony | NoneHarmony;

export interface RhythmProfile {
  onsetBeats: number[];
  medianIOI: number;
  subdivisionHint?: 'quarter' | '8th' | '16th';
}

export interface DensityProfile {
  noteCount: number;
  notesPerBar: number;
}

export interface RegisterProfile {
  min: number;
  median: number;
  max: number;
}

export interface VelocityProfile {
  mean: number;
  variance: number;
}

export interface PhraseHints {
  pitchNgrams: string[];
  intervals: number[];
}

export type GestureDurationClass = 'staccato' | 'short' | 'medium' | 'hold';

export interface ReferenceGestureEvent {
  barIndex: number;
  beatInBar: number;
  durationClass: GestureDurationClass;
  intervalFromPrev: number;
  contourPitch: number;
  velocityNorm: number;
  pc: number;
  toneHint: number;
}

export interface ReferenceGesture {
  events: ReferenceGestureEvent[];
}

export interface ReferenceTrackSlice {
  trackId: string;
  trackName: string;
  trackType: TrackType;
  notes: MidiNoteEvent[];
}

export interface ResolvedMusicalEditContext {
  relationship: MusicalRelationship;
  targetSections: Section[];
  reference: ReferenceTrackSlice;
  harmony: ResolvedHarmony;
  rhythmProfile: RhythmProfile;
  density: DensityProfile;
  register: RegisterProfile;
  velocity: VelocityProfile;
  phraseHints?: PhraseHints;
  gesture?: ReferenceGesture;
  constraints: {
    untouchedTrackIds: string[];
    untouchedSectionIds: string[];
    allowedTrackIds?: string[];
    allowedSectionIds?: string[];
    protectTrackIds?: string[];
    protectRoles?: string[];
  };
}

export interface ContextualGenerationInput {
  relationship: MusicalRelationship;
  targetSection: { id: string; type: string; startBar: number; length: number };
  reference: ReferenceTrackSlice;
  harmony: ResolvedHarmony;
  rhythmProfile: RhythmProfile;
  density: DensityProfile;
  register: RegisterProfile;
  velocity: VelocityProfile;
  phraseHints?: PhraseHints;
  gesture?: ReferenceGesture;
    constraints: {
      untouchedTrackIds: string[];
      untouchedSectionIds: string[];
      allowedTrackIds?: string[];
      allowedSectionIds?: string[];
      protectTrackIds?: string[];
      protectRoles?: string[];
    };
  }

export interface ContextCheck {
  status: CheckStatus;
  reason: string;
}

export interface ContextualEditReport {
  section: ContextCheck;
  reference: ContextCheck;
  harmony: ContextCheck;
  rhythm: ContextCheck;
  density: ContextCheck;
  register: ContextCheck;
  dynamics: ContextCheck;
  novelty: ContextCheck;
  preservation: ContextCheck;
  hardFail: boolean;
}

export type ResolveContextResult =
  | { ok: true; context: ResolvedMusicalEditContext }
  | { ok: false; error: string; ambiguities: string[] };

export function noteSignature(notes: Array<{ pitch: number; startTick?: number; startBeat?: number }>): string {
  return notes
    .map((note) => {
      const onset =
        typeof note.startBeat === 'number'
          ? Math.round(note.startBeat * 4) / 4
          : Math.round((ticksToBars(note.startTick ?? 0) * 4) * 4) / 4;
      return `${note.pitch}@${onset}`;
    })
    .sort()
    .join('|');
}
