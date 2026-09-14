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
import { noteInBarRange, type BarRange } from './editPlan';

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

const SECTION_NAMES: ArrangementSection[] = [
  'intro',
  'verse',
  'chorus',
  'bridge',
  'outro',
  'build',
  'break',
];

/** Relational language that means “use another part as musical context”. */
const CONTEXTUAL_RELATION_RE =
  /\b(matching|match|similarly|similar(?:\s+to)?|like|follows?|following|complementing|complement|based\s+on|inspired\s+by)\b/i;

export function looksLikeContextualMusicalEdit(prompt: string): boolean {
  const t = prompt.trim().toLowerCase();
  if (!/\badd\b/.test(t)) {
    return false;
  }
  return CONTEXTUAL_RELATION_RE.test(t);
}

export function parseContextualEditIntent(prompt: string): MusicalEditIntent | null {
  if (!looksLikeContextualMusicalEdit(prompt)) {
    return null;
  }
  const lowered = prompt.toLowerCase();
  const relationMatch = lowered.match(CONTEXTUAL_RELATION_RE);
  const relationIndex = relationMatch?.index ?? 0;
  const relationToken = relationMatch?.[0] ?? '';
  const relationWord = (relationMatch?.[1] ?? 'match').toLowerCase();
  const relationship: MusicalRelationship = relationWord.startsWith('follow')
    ? 'follow'
    : relationWord.startsWith('complement')
      ? 'complement'
      : 'match';

  const beforeRel = prompt.slice(0, relationIndex);
  const section = extractSectionAfterIn(beforeRel);
  const { referenceTrack, referenceSection } = extractReferenceAfterRelation(
    prompt.slice(relationIndex + relationToken.length)
  );

  const addedPhrase = extractAddedInstrumentPhrase(prompt, relationToken);
  const inferred = inferTrackRole(addedPhrase || prompt);
  const instrument = addedPhrase || inferred.name || 'Guitar';

  return {
    operation: 'add',
    instrument,
    trackType: inferred.trackType === 'other' ? 'guitar' : inferred.trackType,
    ...(section ? { section } : {}),
    referenceTrack,
    ...(referenceSection ? { referenceSection } : {}),
    relationship,
    preserveUnrelated: true,
  };
}

function extractSectionAfterIn(text: string): ArrangementSection | undefined {
  const sectionAlt = SECTION_NAMES.join('|');
  const match = text.match(new RegExp(`\\b(?:in|to|for)\\s+(?:the\\s+)?(${sectionAlt})\\b`, 'i'));
  return match?.[1] ? normalizeSectionType(match[1]) : undefined;
}

function extractReferenceAfterRelation(afterRel: string): {
  referenceTrack: string;
  referenceSection?: ArrangementSection;
} {
  const rest = afterRel.replace(/^\s*(?:to\s+)?(?:the\s+)?(?:by\s+)?/i, '').trim();
  const sectionAlt = SECTION_NAMES.join('|');
  const withParen = rest.match(
    new RegExp(`^(.+?)(?:\\s+track)?\\s*\\(\\s*in\\s+(?:the\\s+)?(${sectionAlt})\\s*\\)\\s*$`, 'i')
  );
  if (withParen?.[1]) {
    const referenceSection = normalizeSectionType(withParen[2]);
    return {
      referenceTrack: collapseReferenceName(withParen[1]),
      ...(referenceSection ? { referenceSection } : {}),
    };
  }
  const withTrack = rest.match(/^(.+?)\s+track\s*$/i);
  if (withTrack?.[1]) {
    return { referenceTrack: collapseReferenceName(withTrack[1]) };
  }
  return { referenceTrack: collapseReferenceName(rest) || 'strings' };
}

function collapseReferenceName(value: string): string {
  return value.replace(/[.,;:]+$/g, '').replace(/\s+/g, ' ').trim();
}

function extractAddedInstrumentPhrase(prompt: string, relationToken: string): string {
  const escaped = relationToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sectionAlt = SECTION_NAMES.join('|');
  const pattern = new RegExp(
    `\\badd\\s+(?:an?\\s+|the\\s+)?(.+?)(?:\\s+(?:in|to|for)\\s+(?:the\\s+)?(?:${sectionAlt}))?(?:\\s+that)?(?:\\s+with)?(?:\\s+${escaped})`,
    'i'
  );
  const match = prompt.match(pattern);
  const phrase = match?.[1]
    ?.replace(/[.,;:]+$/g, '')
    .replace(new RegExp(`\\s+(?:in|to|for)\\s+(?:the\\s+)?(?:${sectionAlt})\\s*$`, 'i'), '')
    .replace(/\s+that\s*$/i, '')
    .replace(/^\s*(?:a|an|the)\s+/i, '')
    .trim();
  return phrase && phrase.length > 0 ? phrase : '';
}

export function contextualIntentToAction(intent: MusicalEditIntent): MusicAction {
  const parameters: Record<string, JsonValue> = {
    allocation: 'create',
    trackType: intent.trackType,
    trackName: intent.instrument,
    referenceTrack: intent.referenceTrack,
    relationship: intent.relationship,
    preserveUnrelated: intent.preserveUnrelated,
  };
  if (intent.section) {
    parameters.section = intent.section;
  }
  if (intent.sections) {
    parameters.sections = intent.sections;
  }
  if (intent.sectionId) {
    parameters.sectionId = intent.sectionId;
  }
  if (intent.referenceSection) {
    parameters.referenceSection = intent.referenceSection;
  }
  return {
    type: 'add_instrument',
    parameters,
    reasoning: `Add ${intent.instrument} that ${intent.relationship}s the ${intent.referenceTrack}`,
  };
}

export function isContextualAddAction(action: MusicAction): boolean {
  if (action.type !== 'add_instrument') {
    return false;
  }
  const rel = action.parameters.relationship;
  const ref = action.parameters.referenceTrack;
  return typeof rel === 'string' && rel.length > 0 && typeof ref === 'string' && ref.length > 0;
}

export function resolveEditSectionsFromParameters(
  project: MusicProject,
  parameters: Record<string, unknown>
): Section[] {
  if (typeof parameters.sectionId === 'string' && parameters.sectionId.trim().length > 0) {
    const byId = project.arrangement.find((section) => section.id === parameters.sectionId);
    return byId ? [byId] : [];
  }

  if (Array.isArray(parameters.sections)) {
    const sectionTypes = parameters.sections
      .map((section) => (typeof section === 'string' ? normalizeSectionType(section) : undefined))
      .filter((section): section is ArrangementSection => Boolean(section));
    if (sectionTypes.length > 0) {
      const matched = project.arrangement.filter((section) => sectionTypes.includes(section.type));
      return matched.length > 0 ? matched : [];
    }
  }

  const sectionType = normalizeSectionType(parameters.section ?? parameters.target);
  if (sectionType) {
    return project.arrangement.filter((section) => section.type === sectionType);
  }

  return [];
}

function normalizeSectionType(value: unknown): ArrangementSection | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const lowered = value.trim().toLowerCase();
  return SECTION_NAMES.find((name) => name === lowered);
}

export function resolveMusicalEditContext(
  project: MusicProject,
  intent: MusicalEditIntent | Record<string, unknown>
): ResolveContextResult {
  const normalized = normalizeIntent(intent);
  const targetSections = resolveEditSectionsFromParameters(project, {
    ...(normalized.sectionId ? { sectionId: normalized.sectionId } : {}),
    ...(normalized.section ? { section: normalized.section } : {}),
    ...(normalized.sections ? { sections: normalized.sections } : {}),
  });

  if (targetSections.length === 0) {
    return {
      ok: false,
      error: `Could not resolve target section "${normalized.section ?? normalized.sectionId ?? 'unknown'}".`,
      ambiguities: ['section'],
    };
  }

  const reference = resolveReferenceTrack(project, normalized.referenceTrack);
  if (!reference.ok) {
    return reference;
  }

  const referenceSections = normalized.referenceSection
    ? resolveEditSectionsFromParameters(project, { section: normalized.referenceSection })
    : targetSections;
  if (normalized.referenceSection && referenceSections.length === 0) {
    return {
      ok: false,
      error: `Could not resolve reference section "${normalized.referenceSection}".`,
      ambiguities: ['section'],
    };
  }
  const notes = extractNotesInSections(
    reference.track,
    referenceSections.length > 0 ? referenceSections : targetSections
  );
  const harmony = resolveHarmony(project, reference.track, targetSections, notes);
  const rhythmProfile = analyzeRhythm(notes, targetSections);
  const density = analyzeDensity(notes, targetSections);
  const register = analyzeRegister(notes);
  const velocity = analyzeVelocity(notes);
  const phraseHints = analyzePhraseHints(notes);

  const untouchedTrackIds = project.tracks.map((track) => track.id);
  const targetIds = new Set(targetSections.map((section) => section.id));
  const untouchedSectionIds = project.arrangement
    .filter((section) => !targetIds.has(section.id))
    .map((section) => section.id);

  const context: ResolvedMusicalEditContext = {
    relationship: normalized.relationship,
    targetSections,
    reference: {
      trackId: reference.track.id,
      trackName: reference.track.name,
      trackType: reference.track.type,
      notes,
    },
    harmony,
    rhythmProfile,
    density,
    register,
    velocity,
    constraints: { untouchedTrackIds, untouchedSectionIds },
  };
  if (phraseHints) {
    context.phraseHints = phraseHints;
  }
  const primarySection = targetSections[0];
  if (normalized.relationship === 'match' && primarySection) {
    const gesture = analyzeReferenceGesture(notes, primarySection);
    if (gesture) {
      context.gesture = gesture;
    }
  }

  return { ok: true, context };
}

export function toContextualGenerationInput(
  context: ResolvedMusicalEditContext,
  section: Section
): ContextualGenerationInput {
  const notes = notesInSection(context.reference.notes, section, context.targetSections);
  const gesture =
    context.relationship === 'match' ? analyzeReferenceGesture(notes, section) : context.gesture;
  return {
    relationship: context.relationship,
    targetSection: {
      id: section.id,
      type: section.type,
      startBar: section.startBar,
      length: section.length,
    },
    reference: {
      ...context.reference,
      notes,
    },
    harmony: sliceHarmony(context.harmony, section, context.targetSections),
    rhythmProfile: analyzeRhythm(notes, [section]),
    density: analyzeDensity(notes, [section]),
    register: notes.length > 0 ? analyzeRegister(notes) : context.register,
    velocity: notes.length > 0 ? analyzeVelocity(notes) : context.velocity,
    ...(context.phraseHints ? { phraseHints: context.phraseHints } : {}),
    ...(gesture ? { gesture } : {}),
    constraints: context.constraints,
  };
}

function notesInSection(notes: MidiNoteEvent[], section: Section, allTargets: Section[]): MidiNoteEvent[] {
  if (allTargets.length <= 1) {
    return notes;
  }
  return notes.filter((note) => noteOverlapsSection(note, section));
}

function sliceHarmony(
  harmony: ResolvedHarmony,
  section: Section,
  allTargets: Section[]
): ResolvedHarmony {
  if (harmony.kind !== 'constraint' || allTargets.length <= 1) {
    return harmony;
  }
  const offset = Math.max(0, section.startBar - (allTargets[0]?.startBar ?? section.startBar));
  const pitchClassesByBar = harmony.pitchClassesByBar.slice(offset, offset + section.length);
  return {
    kind: 'constraint',
    source: 'reference_midi',
    pitchClassesByBar,
    changeBars: computeChangeBars(pitchClassesByBar),
  };
}

function normalizeIntent(intent: MusicalEditIntent | Record<string, unknown>): MusicalEditIntent {
  if ('operation' in intent && intent.operation === 'add' && typeof intent.referenceTrack === 'string') {
    return intent as MusicalEditIntent;
  }
  const raw = intent as Record<string, unknown>;
  const referenceTrack =
    typeof raw.referenceTrack === 'string' ? raw.referenceTrack : 'strings';
  const relationship = parseRelationship(raw.relationship);
  const trackType =
    typeof raw.trackType === 'string' ? normalizeTrackType(raw.trackType) : 'guitar';
  const instrument =
    typeof raw.trackName === 'string'
      ? raw.trackName
      : typeof raw.instrument === 'string'
        ? raw.instrument
        : 'Guitar';
  const section = normalizeSectionType(raw.section);
  const referenceSection = normalizeSectionType(raw.referenceSection);
  const sectionId = typeof raw.sectionId === 'string' ? raw.sectionId : undefined;
  const sections = Array.isArray(raw.sections)
    ? raw.sections
        .map((value) => normalizeSectionType(value))
        .filter((value): value is ArrangementSection => Boolean(value))
    : undefined;

  return {
    operation: 'add',
    instrument,
    trackType: trackType === 'other' ? 'guitar' : trackType,
    ...(section ? { section } : {}),
    ...(sections && sections.length > 0 ? { sections } : {}),
    ...(sectionId ? { sectionId } : {}),
    ...(referenceSection ? { referenceSection } : {}),
    referenceTrack,
    relationship,
    preserveUnrelated: raw.preserveUnrelated !== false,
  };
}

function parseRelationship(value: unknown): MusicalRelationship {
  if (value === 'follow' || value === 'complement' || value === 'counter' || value === 'match') {
    return value;
  }
  return 'match';
}

function resolveReferenceTrack(
  project: MusicProject,
  query: string
): { ok: true; track: Track } | { ok: false; error: string; ambiguities: string[] } {
  const inferred = inferTrackRole(query);
  const q = query.toLowerCase().replace(/\s+/g, ' ').trim();
  const exactType = project.tracks.filter(
    (track) => inferred.trackType !== 'other' && track.type === inferred.trackType
  );
  const nameMatches = project.tracks.filter((track) => {
    const name = track.name.toLowerCase();
    return name.includes(q) || q.includes(name);
  });

  let candidates = exactType;
  if (candidates.length === 0) {
    candidates = nameMatches;
  }
  if (candidates.length > 1 && nameMatches.length === 1) {
    candidates = nameMatches;
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      error: `Could not resolve reference track “${query}”.`,
      ambiguities: ['reference'],
    };
  }
  if (candidates.length > 1) {
    return {
      ok: false,
      error: `Ambiguous reference track “${query}”: ${candidates.map((track) => track.name).join(', ')}.`,
      ambiguities: ['reference'],
    };
  }

  return { ok: true, track: candidates[0]! };
}

function extractNotesInSections(track: Track, sections: Section[]): MidiNoteEvent[] {
  const clips = getTrackClips(track);
  const collected: MidiNoteEvent[] = [];
  for (const clip of clips) {
    const clipStart = clip.startBar;
    for (const note of clip.notes) {
      const absStartBar = clipStart + ticksToBars(note.startTick);
      const absEndBar = absStartBar + ticksToBars(Math.max(1, note.durationTicks));
      if (sections.some((section) => rangesOverlap(absStartBar, absEndBar, section.startBar, section.startBar + section.length))) {
        collected.push(note);
      }
    }
  }
  return collected.sort((a, b) => a.startTick - b.startTick);
}

function noteOverlapsSection(note: MidiNoteEvent, section: Section): boolean {
  const startBar = 1 + ticksToBars(note.startTick);
  const endBar = startBar + ticksToBars(Math.max(1, note.durationTicks));
  return rangesOverlap(startBar, endBar, section.startBar, section.startBar + section.length);
}

function rangesOverlap(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && a1 > b0;
}

function resolveHarmony(
  project: MusicProject,
  referenceTrack: Track,
  sections: Section[],
  notes: MidiNoteEvent[]
): ResolvedHarmony {
  const fromPlan = readStringArray(
    (project.metadata?.musicPlan as { harmony?: { progression?: unknown } } | undefined)?.harmony?.progression
  );
  if (fromPlan) {
    return { kind: 'explicit', source: 'musicPlan', symbols: fromPlan };
  }

  const fromIntent = readStringArray(
    (project.metadata?.coreMusicIntent as { explicitProgression?: unknown } | undefined)?.explicitProgression
  );
  if (fromIntent) {
    return { kind: 'explicit', source: 'coreMusicIntent', symbols: fromIntent };
  }

  const fromTrack = readStringArray(referenceTrack.midiData?.chordProgression);
  if (fromTrack) {
    return { kind: 'explicit', source: 'chordProgression', symbols: fromTrack };
  }

  if (notes.length === 0) {
    return { kind: 'none' };
  }

  const totalBars = sections.reduce((sum, section) => sum + section.length, 0);
  const origin = Math.min(...sections.map((section) => section.startBar));
  const pitchClassesByBar: number[][] = [];
  for (let i = 0; i < totalBars; i++) {
    pitchClassesByBar.push([]);
  }

  const clips = getTrackClips(referenceTrack);
  for (const clip of clips) {
    for (const note of clip.notes) {
      const absStartBar = clip.startBar + ticksToBars(note.startTick);
      const barIndex = Math.floor(absStartBar) - origin;
      if (barIndex < 0 || barIndex >= totalBars) {
        continue;
      }
      const pc = ((note.pitch % 12) + 12) % 12;
      const bucket = pitchClassesByBar[barIndex]!;
      if (!bucket.includes(pc)) {
        bucket.push(pc);
      }
    }
  }

  for (const bucket of pitchClassesByBar) {
    bucket.sort((a, b) => a - b);
  }

  if (pitchClassesByBar.every((bucket) => bucket.length === 0)) {
    return { kind: 'none' };
  }

  return {
    kind: 'constraint',
    source: 'reference_midi',
    pitchClassesByBar,
    changeBars: computeChangeBars(pitchClassesByBar),
  };
}

function computeChangeBars(pitchClassesByBar: number[][]): number[] {
  const changes = [0];
  for (let i = 1; i < pitchClassesByBar.length; i++) {
    if (pitchClassesByBar[i]!.join(',') !== pitchClassesByBar[i - 1]!.join(',')) {
      changes.push(i);
    }
  }
  return changes;
}

function readStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    return null;
  }
  const symbols = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  return symbols.length > 0 ? symbols : null;
}

function analyzeRhythm(notes: MidiNoteEvent[], sections: Section[]): RhythmProfile {
  const originBar = Math.min(...sections.map((section) => section.startBar));
  const originTick = barsToTicks(originBar - 1);
  const onsetBeats = notes
    .map((note) => {
      const absTick = note.startTick + originTick;
      return Math.round((absTick / PPQ) * 4) / 4;
    })
    .sort((a, b) => a - b);

  const unique = [...new Set(onsetBeats)];
  const iois: number[] = [];
  for (let i = 1; i < unique.length; i++) {
    iois.push(unique[i]! - unique[i - 1]!);
  }
  const medianIOI = median(iois) ?? 1;
  let subdivisionHint: RhythmProfile['subdivisionHint'];
  if (medianIOI <= 0.5) {
    subdivisionHint = '16th';
  } else if (medianIOI <= 1) {
    subdivisionHint = '8th';
  } else {
    subdivisionHint = 'quarter';
  }

  return { onsetBeats: unique, medianIOI, subdivisionHint };
}

function analyzeDensity(notes: MidiNoteEvent[], sections: Section[]): DensityProfile {
  const bars = Math.max(1, sections.reduce((sum, section) => sum + section.length, 0));
  return { noteCount: notes.length, notesPerBar: notes.length / bars };
}

function analyzeRegister(notes: MidiNoteEvent[]): RegisterProfile {
  if (notes.length === 0) {
    return { min: 60, median: 64, max: 72 };
  }
  const pitches = notes.map((note) => note.pitch).sort((a, b) => a - b);
  return {
    min: pitches[0]!,
    median: median(pitches) ?? 64,
    max: pitches[pitches.length - 1]!,
  };
}

function analyzeVelocity(notes: MidiNoteEvent[]): VelocityProfile {
  if (notes.length === 0) {
    return { mean: 80, variance: 0 };
  }
  const values = notes.map((note) => note.velocity);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.length < 2
      ? 0
      : values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return { mean, variance };
}

const GESTURE_EVENT_CAP = 16;
const SIXTEENTH = 0.25;

function durationClassFromTicks(durationTicks: number): GestureDurationClass {
  if (durationTicks < PPQ * 0.35) {
    return 'staccato';
  }
  if (durationTicks < PPQ) {
    return 'short';
  }
  if (durationTicks < PPQ * 3) {
    return 'medium';
  }
  return 'hold';
}

export function analyzeReferenceGesture(
  notes: MidiNoteEvent[],
  section: { startBar: number; length: number }
): ReferenceGesture | undefined {
  if (notes.length === 0) {
    return undefined;
  }

  const sorted = [...notes].sort((left, right) => left.startTick - right.startTick || left.pitch - right.pitch);
  type Bucket = { barIndex: number; beatInBar: number; pitches: number[]; velocities: number[]; durationTicks: number };
  const buckets: Bucket[] = [];

  for (const note of sorted) {
    const absBar = 1 + ticksToBars(note.startTick);
    const barIndex = Math.floor(absBar) - section.startBar;
    if (barIndex < 0 || barIndex >= section.length) {
      continue;
    }
    const beatInBar = Math.round(((absBar - Math.floor(absBar)) * 4) * 4) / 4;
    const quantizedBeat = Math.round(beatInBar / SIXTEENTH) * SIXTEENTH;
    const last = buckets[buckets.length - 1];
    if (last && last.barIndex === barIndex && Math.abs(last.beatInBar - quantizedBeat) < 0.12) {
      last.pitches.push(note.pitch);
      last.velocities.push(note.velocity);
      last.durationTicks = Math.max(last.durationTicks, note.durationTicks);
      continue;
    }
    buckets.push({
      barIndex,
      beatInBar: quantizedBeat,
      pitches: [note.pitch],
      velocities: [note.velocity],
      durationTicks: note.durationTicks,
    });
    if (buckets.length >= GESTURE_EVENT_CAP) {
      break;
    }
  }

  if (buckets.length === 0) {
    return undefined;
  }

  const peakVelocity = Math.max(1, ...buckets.flatMap((bucket) => bucket.velocities));
  const events: ReferenceGestureEvent[] = buckets.map((bucket, index) => {
    const contourPitch = Math.max(...bucket.pitches);
    const prevPitch = index === 0 ? contourPitch : Math.max(...buckets[index - 1]!.pitches);
    const meanVel = bucket.velocities.reduce((sum, value) => sum + value, 0) / bucket.velocities.length;
    return {
      barIndex: bucket.barIndex,
      beatInBar: bucket.beatInBar,
      durationClass: durationClassFromTicks(bucket.durationTicks),
      intervalFromPrev: index === 0 ? 0 : contourPitch - prevPitch,
      contourPitch,
      velocityNorm: Math.max(0.15, Math.min(1, meanVel / peakVelocity)),
      pc: ((contourPitch % 12) + 12) % 12,
      toneHint: new Set(bucket.pitches.map((pitch) => ((pitch % 12) + 12) % 12)).size,
    };
  });

  return { events };
}

function analyzePhraseHints(notes: MidiNoteEvent[]): PhraseHints | undefined {
  if (notes.length < 4) {
    return undefined;
  }
  const pitches = [...notes].sort((a, b) => a.startTick - b.startTick).map((note) => note.pitch);
  const ngrams: string[] = [];
  for (let i = 0; i <= pitches.length - 4; i++) {
    ngrams.push(pitches.slice(i, i + 4).join(','));
  }
  const intervals: number[] = [];
  for (let i = 1; i < Math.min(pitches.length, 8); i++) {
    intervals.push(pitches[i]! - pitches[i - 1]!);
  }
  return { pitchNgrams: ngrams.slice(0, 8), intervals };
}

function median(values: number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1]! + sorted[mid]!) / 2;
  }
  return sorted[mid];
}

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

export function validateContextualEdit(
  before: MusicProject,
  after: MusicProject,
  context: ResolvedMusicalEditContext,
  newTrackId: string,
  allocation: 'create' | 'modify' = 'create'
): ContextualEditReport {
  const targetIds = new Set(context.targetSections.map((section) => section.id));
  const targetRanges = context.targetSections.map((section) => ({
    start: section.startBar,
    end: section.startBar + section.length,
  }));

  const thisEditClips = clipsIntroducedByEdit(before, after, newTrackId, targetIds, allocation);
  const targetNotes = thisEditClips.flatMap((clip) =>
    clip.notes.filter((note) => noteInClipRange(note, clip.startBar, targetRanges))
  );

  const sectionCheck = checkSection(thisEditClips, targetIds, targetRanges);
  const referenceCheck: ContextCheck =
    context.reference.trackId && after.tracks.some((track) => track.id === context.reference.trackId)
      ? { status: 'PASS', reason: `Resolved ${context.reference.trackName}` }
      : { status: 'FAIL', reason: 'Reference track missing after apply' };

  const notesCheck: ContextCheck =
    targetNotes.length > 0
      ? { status: 'PASS', reason: `${targetNotes.length} notes generated` }
      : { status: 'FAIL', reason: 'New instrument has no notes in the target section' };

      const preservation = checkPreservation(before, after, context, newTrackId, allocation);
  const novelty = checkNovelty(targetNotes, context.reference.notes);
  const harmony = checkHarmony(targetNotes, context, targetRanges);
  const density = checkDensity(targetNotes, context);
  const register = checkRegister(targetNotes, context);
  const rhythm = checkRhythm(targetNotes, context);
  const dynamics = checkDynamics(targetNotes, context);

  const section: ContextCheck =
    sectionCheck.status === 'FAIL'
      ? sectionCheck
      : notesCheck.status === 'FAIL'
        ? notesCheck
        : sectionCheck;

  const report: ContextualEditReport = {
    section,
    reference: referenceCheck,
    harmony,
    rhythm,
    density,
    register,
    dynamics,
    novelty,
    preservation,
    hardFail: false,
  };
  report.hardFail = [
    report.section,
    report.reference,
    report.novelty,
    report.preservation,
  ].some((check) => check.status === 'FAIL') || notesCheck.status === 'FAIL';

  return report;
}

function clipsIntroducedByEdit(
  before: MusicProject,
  after: MusicProject,
  trackId: string,
  targetIds: Set<string>,
  allocation: 'create' | 'modify'
): ReturnType<typeof getTrackClips> {
  const afterTrack = after.tracks.find((track) => track.id === trackId);
  const afterClips = afterTrack ? getTrackClips(afterTrack) : [];
  const beforeTrack = before.tracks.find((track) => track.id === trackId);
  if (!beforeTrack) {
    return afterClips;
  }
  if (allocation === 'modify') {
    return afterClips.filter((clip) => {
      if (clip.sectionId && !targetIds.has(clip.sectionId)) {
        return false;
      }
      const prev = getTrackClips(beforeTrack).find((candidate) => candidate.id === clip.id);
      if (!prev) {
        return true;
      }
      return noteSignature(prev.notes) !== noteSignature(clip.notes);
    });
  }
  const preexistingIds = new Set(getTrackClips(beforeTrack).map((clip) => clip.id));
  return afterClips.filter((clip) => !preexistingIds.has(clip.id));
}

function noteAbsStartBar(note: MidiNoteEvent, clipStartBar: number): number {
  return clipStartBar + ticksToBars(note.startTick);
}

function noteInClipRange(
  note: MidiNoteEvent,
  clipStartBar: number,
  targetRanges: Array<{ start: number; end: number }>
): boolean {
  const start = noteAbsStartBar(note, clipStartBar);
  return targetRanges.some((range) => start >= range.start && start < range.end);
}

function checkSection(
  clips: { sectionId?: string; startBar: number; notes: MidiNoteEvent[] }[],
  targetIds: Set<string>,
  targetRanges: Array<{ start: number; end: number }>
): ContextCheck {
  if (clips.some((clip) => clip.sectionId && !targetIds.has(clip.sectionId))) {
    return { status: 'FAIL', reason: 'New clips exist outside the target section' };
  }
  const outside = clips.some((clip) =>
    clip.notes.some((note) => !noteInClipRange(note, clip.startBar, targetRanges))
  );
  if (outside) {
    return { status: 'FAIL', reason: 'New notes fall outside the target section bar range' };
  }
  return { status: 'PASS', reason: 'Notes confined to target section' };
}

function checkPreservation(
  before: MusicProject,
  after: MusicProject,
  context: ResolvedMusicalEditContext,
  editedTrackId: string,
  allocation: 'create' | 'modify'
): ContextCheck {
  const beforeIds = new Set(before.tracks.map((track) => track.id));
  const allowed = new Set(context.constraints.allowedTrackIds ?? []);
  if (allocation === 'modify' || !beforeIds.has(editedTrackId)) {
    allowed.add(editedTrackId);
  }
  const protectedIds = new Set(context.constraints.protectTrackIds ?? []);

  for (const track of after.tracks) {
    if (allowed.has(track.id)) {
      continue;
    }
    if (!beforeIds.has(track.id)) {
      return { status: 'FAIL', reason: `Unexpected extra track ${track.name}` };
    }
  }

  for (const trackId of context.constraints.untouchedTrackIds) {
    if (allowed.has(trackId)) {
      continue;
    }
    const prev = before.tracks.find((track) => track.id === trackId);
    const next = after.tracks.find((track) => track.id === trackId);
    if (!prev || !next) {
      return { status: 'FAIL', reason: `Missing preserved track ${trackId}` };
    }
    if (!tracksMusicallyEqual(prev, next)) {
      return { status: 'FAIL', reason: `Unrelated track “${prev.name}” was modified` };
    }
  }

  for (const trackId of protectedIds) {
    const prev = before.tracks.find((track) => track.id === trackId);
    const next = after.tracks.find((track) => track.id === trackId);
    if (!prev || !next) {
      return { status: 'FAIL', reason: `Missing protected track ${trackId}` };
    }
    if (!tracksMusicallyEqual(prev, next)) {
      return { status: 'FAIL', reason: `Protected track “${prev.name}” was modified` };
    }
  }

  return { status: 'PASS', reason: 'Unrelated tracks and sections preserved' };
}

export function validateEditScope(
  before: MusicProject,
  after: MusicProject,
  scope: {
    allowedTrackIds: string[];
    allowedSectionIds: string[];
    protectTrackIds: string[];
    protectRoles: string[];
    createdTrackIds: string[];
    editedTrackIds: string[];
    allowedBarRange?: BarRange;
  }
): { ok: true } | { ok: false; reason: string } {
  const allowed = new Set([...scope.allowedTrackIds, ...scope.createdTrackIds, ...scope.editedTrackIds]);
  const beforeIds = new Set(before.tracks.map((track) => track.id));
  const allowedSections = new Set(scope.allowedSectionIds);
  const barRange = scope.allowedBarRange;

  for (const track of after.tracks) {
    if (!beforeIds.has(track.id) && !scope.createdTrackIds.includes(track.id)) {
      return { ok: false, reason: `Unexpected extra track ${track.name}` };
    }
  }

  for (const prev of before.tracks) {
    const next = after.tracks.find((track) => track.id === prev.id);
    if (!next) {
      if (allowed.has(prev.id)) {
        continue;
      }
      return { ok: false, reason: `Missing preserved track ${prev.name}` };
    }
    const protectedByRole = scope.protectRoles.some((role) => trackMatchesProtectRoleLocal(prev, role));
    if (scope.protectTrackIds.includes(prev.id) || protectedByRole) {
      if (!tracksNotesEqual(prev, next)) {
        return { ok: false, reason: `Protected track “${prev.name}” was modified` };
      }
      continue;
    }
    if (!allowed.has(prev.id) && !tracksNotesEqual(prev, next)) {
      return { ok: false, reason: `Track “${prev.name}” was not in the allowed mutation scope` };
    }
    if (allowed.has(prev.id) && allowedSections.size > 0) {
      const prevOutside = getTrackClips(prev).filter((clip) => clip.sectionId && !allowedSections.has(clip.sectionId));
      const nextOutside = getTrackClips(next).filter((clip) => clip.sectionId && !allowedSections.has(clip.sectionId));
      if (noteSignature(prevOutside.flatMap((clip) => clip.notes)) !== noteSignature(nextOutside.flatMap((clip) => clip.notes))) {
        return { ok: false, reason: `Track “${prev.name}” changed outside the allowed sections` };
      }
    }
    if (allowed.has(prev.id) && barRange) {
      if (noteSignature(notesOutsideBarRange(prev, barRange)) !== noteSignature(notesOutsideBarRange(next, barRange))) {
        return { ok: false, reason: `Track “${prev.name}” changed outside the planned bar range` };
      }
    }
  }

  for (const createdId of scope.createdTrackIds) {
    const created = after.tracks.find((track) => track.id === createdId);
    if (!created) {
      return { ok: false, reason: 'Planned new track is missing after apply' };
    }
    if (allowedSections.size > 0) {
      const leaked = getTrackClips(created).some((clip) => clip.sectionId && !allowedSections.has(clip.sectionId) && clip.notes.length > 0);
      if (leaked) {
        return { ok: false, reason: `New track “${created.name}” has material outside the allowed sections` };
      }
    }
    if (barRange && notesOutsideBarRange(created, barRange).length > 0) {
      return { ok: false, reason: `New track “${created.name}” has material outside the planned bar range` };
    }
  }

  return { ok: true };
}

function notesOutsideBarRange(track: Track, range: BarRange) {
  return getTrackClips(track).flatMap((clip) => (
    clip.notes.filter((entry) => !noteInBarRange(entry.startTick, clip.startBar, range))
  ));
}

function trackMatchesProtectRoleLocal(track: Track, role: string): boolean {
  const lowered = role.toLowerCase().trim();
  if (lowered === 'melody' || lowered === 'lead') {
    return track.type === 'lead' || track.type === 'synth_lead' || /\b(melody|lead)\b/i.test(track.name);
  }
  return track.type === lowered || track.name.toLowerCase().includes(lowered);
}

function tracksNotesEqual(a: Track, b: Track): boolean {
  const aClips = getTrackClips(a);
  const bClips = getTrackClips(b);
  if (aClips.length !== bClips.length) {
    return false;
  }
  return noteSignature(aClips.flatMap((clip) => clip.notes)) === noteSignature(bClips.flatMap((clip) => clip.notes));
}

function tracksMusicallyEqual(a: Track, b: Track): boolean {
  if (a.type !== b.type || a.muted !== b.muted) {
    return false;
  }
  const aClips = getTrackClips(a);
  const bClips = getTrackClips(b);
  if (aClips.length !== bClips.length) {
    return false;
  }
  const sortClips = (clips: ReturnType<typeof getTrackClips>) =>
    [...clips].sort((left, right) => left.startBar - right.startBar || left.id.localeCompare(right.id));
  const left = sortClips(aClips);
  const right = sortClips(bClips);
  for (let i = 0; i < left.length; i++) {
    const l = left[i]!;
    const r = right[i]!;
    if (l.startBar !== r.startBar || l.section !== r.section) {
      return false;
    }
    if (noteSignature(l.notes) !== noteSignature(r.notes)) {
      return false;
    }
  }
  return true;
}

function checkNovelty(generated: MidiNoteEvent[], reference: MidiNoteEvent[]): ContextCheck {
  if (generated.length === 0) {
    return { status: 'FAIL', reason: 'No generated notes to compare' };
  }
  if (reference.length === 0) {
    return { status: 'PASS', reason: 'No reference notes to copy' };
  }
  if (noteSignature(generated) === noteSignature(reference)) {
    return { status: 'FAIL', reason: 'Generated part is a note-for-note copy of the reference' };
  }
  return { status: 'PASS', reason: 'Generated part is distinct from the reference' };
}

function checkHarmony(
  generated: MidiNoteEvent[],
  context: ResolvedMusicalEditContext,
  targetRanges: Array<{ start: number; end: number }>
): ContextCheck {
  void targetRanges;
  if (generated.length === 0) {
    return { status: 'WARN', reason: 'No notes for harmony check' };
  }
  const genPcs = new Set(generated.map((note) => ((note.pitch % 12) + 12) % 12));

  if (context.harmony.kind === 'explicit') {
    const allowed = new Set<number>();
    for (const symbol of context.harmony.symbols) {
      const parsed = symbol.match(/^([A-G](?:#|b)?)/);
      const roots: Record<string, number> = {
        C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5,
        'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
      };
      const root = parsed?.[1] ? roots[parsed[1]] : undefined;
      if (root === undefined) {
        continue;
      }
      for (const interval of [0, 3, 4, 7, 10, 11]) {
        allowed.add((root + interval) % 12);
      }
    }
    const overlap = [...genPcs].filter((pc) => allowed.has(pc)).length;
    const ratio = allowed.size === 0 ? 1 : overlap / genPcs.size;
    if (ratio >= 0.55) {
      return { status: 'PASS', reason: `Explicit harmony overlap ${(ratio * 100).toFixed(0)}%` };
    }
    return { status: 'WARN', reason: `Low explicit harmony overlap ${(ratio * 100).toFixed(0)}%` };
  }

  if (context.harmony.kind === 'constraint') {
    const allowed = new Set(context.harmony.pitchClassesByBar.flat());
    const overlap = [...genPcs].filter((pc) => allowed.has(pc)).length;
    const ratio = allowed.size === 0 ? 1 : overlap / genPcs.size;
    if (ratio >= 0.5) {
      return { status: 'PASS', reason: `Constraint harmony overlap ${(ratio * 100).toFixed(0)}%` };
    }
    return { status: 'WARN', reason: `Low constraint harmony overlap ${(ratio * 100).toFixed(0)}%` };
  }

  return { status: 'WARN', reason: 'No confirmed or inferred harmony to score' };
}

function checkDensity(generated: MidiNoteEvent[], context: ResolvedMusicalEditContext): ContextCheck {
  const bars = Math.max(1, context.targetSections.reduce((sum, section) => sum + section.length, 0));
  const generatedPerBar = generated.length / bars;
  const ref = context.density.notesPerBar || 1;
  const ratio = generatedPerBar / ref;
  if (ratio >= 0.5 && ratio <= 2) {
    return { status: 'PASS', reason: `Density ratio ${ratio.toFixed(2)}` };
  }
  return { status: 'WARN', reason: `Density ratio ${ratio.toFixed(2)} outside 0.5–2.0` };
}

function checkRegister(generated: MidiNoteEvent[], context: ResolvedMusicalEditContext): ContextCheck {
  if (generated.length === 0) {
    return { status: 'WARN', reason: 'No notes for register check' };
  }
  const medianPitch = median(generated.map((note) => note.pitch)) ?? context.register.median;
  const delta = Math.abs(medianPitch - context.register.median);
  if (delta <= 15) {
    return { status: 'PASS', reason: `Register delta ${delta.toFixed(1)} semitones` };
  }
  return { status: 'WARN', reason: `Register delta ${delta.toFixed(1)} semitones` };
}

function checkRhythm(generated: MidiNoteEvent[], context: ResolvedMusicalEditContext): ContextCheck {
  if (context.rhythmProfile.onsetBeats.length === 0 || generated.length === 0) {
    return { status: 'WARN', reason: 'Insufficient onsets for rhythm check' };
  }
  const genOnsets = new Set(
    generated.map((note) => Math.round((note.startTick / PPQ) * 4) / 4 % 4)
  );
  const refOnsets = new Set(context.rhythmProfile.onsetBeats.map((beat) => ((beat % 4) + 4) % 4));
  let hits = 0;
  for (const onset of genOnsets) {
    for (const ref of refOnsets) {
      if (Math.abs(onset - ref) < 0.26 || Math.abs(onset - ref) > 3.74) {
        hits += 1;
        break;
      }
    }
  }
  const ratio = hits / Math.max(1, genOnsets.size);
  if (ratio >= 0.35) {
    return { status: 'PASS', reason: `Onset grid correlation ${(ratio * 100).toFixed(0)}%` };
  }
  return { status: 'WARN', reason: `Onset grid correlation ${(ratio * 100).toFixed(0)}%` };
}

function checkDynamics(generated: MidiNoteEvent[], context: ResolvedMusicalEditContext): ContextCheck {
  if (generated.length === 0) {
    return { status: 'WARN', reason: 'No notes for dynamics check' };
  }
  const mean = generated.reduce((sum, note) => sum + note.velocity, 0) / generated.length;
  const delta = Math.abs(mean - context.velocity.mean);
  if (delta <= 28) {
    return { status: 'PASS', reason: `Velocity mean delta ${delta.toFixed(0)}` };
  }
  return { status: 'WARN', reason: `Velocity mean delta ${delta.toFixed(0)}` };
}

export function formatContextualEditReport(report: ContextualEditReport): string {
  const lines = [
    `section: ${report.section.status} — ${report.section.reason}`,
    `reference: ${report.reference.status} — ${report.reference.reason}`,
    `harmony: ${report.harmony.status} — ${report.harmony.reason}`,
    `rhythm: ${report.rhythm.status} — ${report.rhythm.reason}`,
    `density: ${report.density.status} — ${report.density.reason}`,
    `register: ${report.register.status} — ${report.register.reason}`,
    `dynamics: ${report.dynamics.status} — ${report.dynamics.reason}`,
    `novelty: ${report.novelty.status} — ${report.novelty.reason}`,
    `preservation: ${report.preservation.status} — ${report.preservation.reason}`,
  ];
  return lines.join('\n');
}

export function contextualEditError(report: ContextualEditReport): Error {
  const failed = Object.entries(report)
    .filter((entry) => entry[0] !== 'hardFail' && (entry[1] as ContextCheck).status === 'FAIL')
    .map(([key, value]) => `${key}: ${(value as ContextCheck).reason}`);
  return new Error(`Contextual edit validation failed.\n${formatContextualEditReport(report)}\n${failed.join('\n')}`);
}
