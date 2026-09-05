import type { AIResponse, MusicAction, MusicProject, Track } from '../common/types';
import { getTrackClips } from '../common/tracks';
import { validateActions } from '../musicEngine/actionValidator';
import { routeUserCommand } from './aiCommandRouter';
import {
  applyClarificationResponse,
  isAmbiguousEditPrompt,
  readAllocation,
  readAllowedBarRange,
  readStringList,
  noteInBarRange,
  type BarRange,
} from './editPlan';
import { composeInterpreterUserPrompt, type FollowUpContext } from './chatSession';
import {
  buildPromptContext,
  interpretPromptWithTrace,
  isDeterministicFallbackResponse,
  type InterpretPromptTrace,
} from './aiInterpreter';
import { executeAIPlan } from './aiPlan';
import { buildInterpreterProjectContext, noteAbsStartBar } from './interpreterProjectContext';
import { applyActionsToProject } from './projectComposer';
import { summarizeProjectDelta } from './projectDiffSummary';
import { parseMusicalTransformSpec } from './musicalTransforms';

export type EvalCaseStatus = 'ok' | 'empty_no_execute' | 'invalid';
export type AbSensitivity = 'CONTEXT_SENSITIVE' | 'RECIPE_SUSPECT';

export interface ProjectContextFingerprint {
  chorusOccupantTypes: string[];
  layerTypes: string[];
  trackIds: string[];
}

export interface MutationFingerprint {
  actionTypes: string[];
  allocations: Array<string | null>;
  mutatedTrackIds: string[];
  targetTypes: string[];
  targetNames: string[];
  newLayerTypes: string[];
}

export interface ScopeFingerprint {
  allowedTrackIds: string[];
  protectTrackIds: string[];
  allowedSectionIds: string[];
  protectRoles: string[];
  protectSectionIds: string[];
  barRange: BarRange | null;
}

export function mutationFingerprint(actions: MusicAction[]): MutationFingerprint {
  const mutatedTrackIds = uniqueSorted(
    actions.flatMap((action) => {
      const parameters = action.parameters as Record<string, unknown>;
      const allowed = readStringList(parameters, 'allowedTrackIds');
      const named = [parameters.trackId, parameters.trackName]
        .filter((value): value is string => typeof value === 'string' && value.length > 0);
      return allowed.length > 0 ? allowed : named;
    })
  );
  return {
    actionTypes: actions.map((action) => action.type).sort(),
    allocations: actions.map((action) => readAllocation(action.parameters as Record<string, unknown>) ?? null),
    mutatedTrackIds,
    targetTypes: uniqueSorted(
      actions.map((action) => String(action.parameters.trackType ?? '')).filter((value) => value.length > 0)
    ),
    targetNames: uniqueSorted(
      actions
        .map((action) => String(action.parameters.trackName ?? action.parameters.trackId ?? ''))
        .filter((value) => value.length > 0)
    ),
    newLayerTypes: uniqueSorted(
      actions
        .filter((action) => action.type === 'add_instrument' && readAllocation(action.parameters as Record<string, unknown>) === 'create')
        .map((action) => String(action.parameters.trackType ?? action.parameters.trackName ?? 'unknown'))
    ),
  };
}

export function scopeFingerprint(actions: MusicAction[]): ScopeFingerprint {
  const range = plannedRange(actions);
  return {
    allowedTrackIds: uniqueSorted(actions.flatMap((action) => readStringList(action.parameters as Record<string, unknown>, 'allowedTrackIds'))),
    protectTrackIds: uniqueSorted(actions.flatMap((action) => readStringList(action.parameters as Record<string, unknown>, 'protectTrackIds'))),
    allowedSectionIds: uniqueSorted(actions.flatMap((action) => readStringList(action.parameters as Record<string, unknown>, 'allowedSectionIds'))),
    protectRoles: uniqueSorted(actions.flatMap((action) => readStringList(action.parameters as Record<string, unknown>, 'protectRoles'))),
    protectSectionIds: uniqueSorted(actions.flatMap((action) => readStringList(action.parameters as Record<string, unknown>, 'protectSectionIds'))),
    barRange: range ?? null,
  };
}

/** @deprecated use mutationFingerprint — kept so older eval dumps stay comparable */
export function planFingerprint(actions: MusicAction[]): MutationFingerprint {
  return mutationFingerprint(actions);
}

export function compareMutationFingerprints(a: MutationFingerprint, b: MutationFingerprint): AbSensitivity {
  return JSON.stringify(a) === JSON.stringify(b) ? 'RECIPE_SUSPECT' : 'CONTEXT_SENSITIVE';
}

export function comparePlanFingerprints(a: MutationFingerprint, b: MutationFingerprint): AbSensitivity {
  return compareMutationFingerprints(a, b);
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort();
}

export interface KeywordFillEvidence {
  allocationFilled: boolean;
  rangeFilled: boolean;
  protectFilled: boolean;
}

export interface CopilotEvalEvidence {
  prompt: string;
  routeKind: string;
  contextFingerprint: ProjectContextFingerprint;
  provider?: AIResponse['provider'];
  model?: string;
  raw: AIResponse;
  afterContextualIntent: AIResponse;
  afterInstrumentIntent: AIResponse;
  stamped: MusicAction[];
  executed: MusicAction[];
  contextualIntentChanged: boolean;
  instrumentIntentChanged: boolean;
  clarificationApplied: boolean;
  keywordFills: KeywordFillEvidence;
  llmExplanation: string;
  deltaLines: string[];
  executedProject?: MusicProject;
  status: EvalCaseStatus;
  invalidReason?: string;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function clipSignature(track: Track | undefined, sectionId?: string): string[] {
  if (!track) {
    return [];
  }
  return getTrackClips(track)
    .filter((clip) => !sectionId || clip.sectionId === sectionId)
    .flatMap((clip) => clip.notes)
    .map((entry) => `${entry.id}:${entry.pitch}:${entry.startTick}:${entry.velocity}`)
    .sort();
}

export function projectContextFingerprint(project: MusicProject): ProjectContextFingerprint {
  const context = buildInterpreterProjectContext(project);
  const chorus = context.occupancyBySection['sec-chorus'] ?? [];
  return {
    chorusOccupantTypes: [...new Set(chorus.map((entry) => entry.type))].sort(),
    layerTypes: Object.keys(context.layersByType).sort(),
    trackIds: context.tracks.map((track) => track.id).sort(),
  };
}

function detectKeywordFills(beforeStamp: MusicAction[], stamped: MusicAction[]): KeywordFillEvidence {
  const beforeAlloc = beforeStamp.some((action) => Boolean(readAllocation(action.parameters as Record<string, unknown>)));
  const afterAlloc = stamped.some((action) => Boolean(readAllocation(action.parameters as Record<string, unknown>)));
  const beforeRange = beforeStamp.some((action) => Boolean(readAllowedBarRange(action.parameters as Record<string, unknown>)));
  const afterRange = stamped.some((action) => Boolean(readAllowedBarRange(action.parameters as Record<string, unknown>)));
  const beforeProtect = beforeStamp.some((action) => readStringList(action.parameters as Record<string, unknown>, 'protectRoles').length > 0);
  const afterProtect = stamped.some((action) => readStringList(action.parameters as Record<string, unknown>, 'protectRoles').length > 0);
  return {
    allocationFilled: !beforeAlloc && afterAlloc,
    rangeFilled: !beforeRange && afterRange,
    protectFilled: !beforeProtect && afterProtect,
  };
}

export function planTargetsChorus(actions: MusicAction[]): boolean {
  return actions.some((action) => {
    const parameters = action.parameters as Record<string, unknown>;
    if (parameters.section === 'chorus') {
      return true;
    }
    if (Array.isArray(parameters.sections) && parameters.sections.includes('chorus')) {
      return true;
    }
    if (readStringList(parameters, 'allowedSectionIds').includes('sec-chorus')) {
      return true;
    }
    const range = readAllowedBarRange(parameters);
    if (range && range.startBar < 17 && range.endBar > 9) {
      return true;
    }
    return false;
  });
}

export function sectionSignatures(project: MusicProject, trackIds: readonly string[], sectionId: string): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const id of trackIds) {
    result[id] = clipSignature(project.tracks.find((track) => track.id === id), sectionId);
  }
  return result;
}

export function signaturesEqual(before: Record<string, string[]>, after: Record<string, string[]>): boolean {
  return JSON.stringify(before) === JSON.stringify(after);
}

export function melodyNotesEqual(before: MusicProject, after: MusicProject): boolean {
  return JSON.stringify(clipSignature(before.tracks.find((track) => track.id === 'tr-melody')))
    === JSON.stringify(clipSignature(after.tracks.find((track) => track.id === 'tr-melody')));
}

export function pianoNotesEqual(before: MusicProject, after: MusicProject): boolean {
  return JSON.stringify(clipSignature(before.tracks.find((track) => track.id === 'tr-piano')))
    === JSON.stringify(clipSignature(after.tracks.find((track) => track.id === 'tr-piano')));
}

export function stringsNotesEqual(before: MusicProject, after: MusicProject): boolean {
  const left = before.tracks.find((track) => track.id === 'tr-strings');
  const right = after.tracks.find((track) => track.id === 'tr-strings');
  if (!left && !right) {
    return true;
  }
  return JSON.stringify(clipSignature(left)) === JSON.stringify(clipSignature(right));
}

export function notesBeforeRangeUnchanged(before: MusicProject, after: MusicProject, range: BarRange): boolean {
  for (const prev of before.tracks) {
    const next = after.tracks.find((track) => track.id === prev.id);
    if (!next) {
      continue;
    }
    const beforeOutside = getTrackClips(prev).flatMap((clip) => (
      clip.notes
        .filter((entry) => noteAbsStartBar(entry.startTick, clip.startBar) < range.startBar)
        .map((entry) => `${clip.id}:${entry.id}:${entry.pitch}:${entry.startTick}`)
    )).sort();
    const afterOutside = getTrackClips(next).flatMap((clip) => (
      clip.notes
        .filter((entry) => noteAbsStartBar(entry.startTick, clip.startBar) < range.startBar)
        .map((entry) => `${clip.id}:${entry.id}:${entry.pitch}:${entry.startTick}`)
    )).sort();
    if (JSON.stringify(beforeOutside) !== JSON.stringify(afterOutside)) {
      return false;
    }
  }
  return true;
}

export function stampedProtectsMelody(actions: MusicAction[]): boolean {
  if (actions.length === 0) {
    return false;
  }
  return actions.every((action) => (
    readStringList(action.parameters as Record<string, unknown>, 'protectRoles')
      .some((role) => role.toLowerCase() === 'melody')
  ));
}

export function bassActionIsModify(actions: MusicAction[]): boolean {
  const bassActions = actions.filter((action) => {
    const parameters = action.parameters as Record<string, unknown>;
    const name = String(parameters.trackName ?? parameters.trackId ?? parameters.trackType ?? '').toLowerCase();
    return name.includes('bass') || parameters.trackType === 'bass';
  });
  return bassActions.length > 0 && bassActions.every((action) => readAllocation(action.parameters as Record<string, unknown>) === 'modify');
}

export function referencesPiano(actions: MusicAction[]): boolean {
  return actions.some((action) => {
    const ref = String(action.parameters.referenceTrack ?? '').toLowerCase();
    return ref.includes('piano') || ref === 'tr-piano';
  });
}

export function hasFollowRelationship(actions: MusicAction[]): boolean {
  return actions.some((action) => String(action.parameters.relationship ?? '').toLowerCase().startsWith('follow'));
}

export function hasCreateAllocation(actions: MusicAction[]): boolean {
  return actions.some((action) => (
    action.type === 'add_instrument'
    && readAllocation(action.parameters as Record<string, unknown>) === 'create'
  ));
}

function publicEvidenceTrace(trace: InterpretPromptTrace): Pick<CopilotEvalEvidence,
  'raw' | 'afterContextualIntent' | 'afterInstrumentIntent' | 'contextualIntentChanged' | 'instrumentIntentChanged' | 'clarificationApplied' | 'provider' | 'model'
> {
  return {
    raw: trace.raw,
    afterContextualIntent: trace.afterContextualIntent,
    afterInstrumentIntent: trace.afterInstrumentIntent,
    contextualIntentChanged: trace.contextualIntentChanged,
    instrumentIntentChanged: trace.instrumentIntentChanged,
    clarificationApplied: trace.clarificationApplied,
    ...(trace.provider !== undefined ? { provider: trace.provider } : {}),
    ...(trace.model !== undefined ? { model: trace.model } : {}),
  };
}

function emptyResponse(): AIResponse {
  return {
    actions: [],
    affectedBars: [],
    affectedTracks: [],
    changes: [],
    explanation: '',
    provider: 'gemini',
  };
}

export async function runInterpretedEditEval(
  prompt: string,
  project: MusicProject,
  options?: { followUp?: FollowUpContext }
): Promise<CopilotEvalEvidence> {
  const composedPrompt = options?.followUp ? composeInterpreterUserPrompt(prompt, options.followUp) : prompt;
  const route = routeUserCommand(prompt, project);
  const contextFingerprint = projectContextFingerprint(project);
  void buildPromptContext(composedPrompt, project);

  const interpreted = await interpretPromptWithTrace(composedPrompt, project, options?.followUp);
  if (!interpreted.ok) {
    return {
      prompt,
      routeKind: route.kind,
      contextFingerprint,
      raw: emptyResponse(),
      afterContextualIntent: emptyResponse(),
      afterInstrumentIntent: emptyResponse(),
      stamped: [],
      executed: [],
      contextualIntentChanged: false,
      instrumentIntentChanged: false,
      clarificationApplied: false,
      keywordFills: { allocationFilled: false, rangeFilled: false, protectFilled: false },
      llmExplanation: '',
      deltaLines: [],
      status: 'invalid',
      invalidReason: interpreted.invalidReason,
    };
  }

  if (isDeterministicFallbackResponse(interpreted.response)) {
    return {
      prompt,
      routeKind: route.kind,
      contextFingerprint,
      ...publicEvidenceTrace(interpreted.trace),
      stamped: [],
      executed: [],
      keywordFills: { allocationFilled: false, rangeFilled: false, protectFilled: false },
      llmExplanation: interpreted.response.explanation,
      deltaLines: [],
      status: 'invalid',
      invalidReason: 'deterministic_fallback',
    };
  }

  let plan = interpreted.response;
  if (isAmbiguousEditPrompt(composedPrompt) || plan.actions.length === 0) {
    plan = applyClarificationResponse(plan);
  }

  const validated = validateActions(plan.actions, project, composedPrompt);
  const keywordFills = detectKeywordFills(interpreted.trace.afterInstrumentIntent.actions, validated.actions);

  const evidenceBase: CopilotEvalEvidence = {
    prompt,
    routeKind: route.kind,
    contextFingerprint,
    ...publicEvidenceTrace(interpreted.trace),
    stamped: cloneJson(validated.actions),
    executed: cloneJson(validated.actions),
    keywordFills,
    llmExplanation: plan.explanation,
    deltaLines: [],
    status: 'ok',
  };

  if (validated.actions.length === 0) {
    return {
      ...evidenceBase,
      status: 'empty_no_execute',
    };
  }

  const executed = executeAIPlan(project, validated.actions, { userPrompt: prompt, recordHistory: false });
  return {
    ...evidenceBase,
    executedProject: executed.project,
    deltaLines: summarizeProjectDelta(project, executed.project),
    status: 'ok',
  };
}

export function composedEqualsExecuted(project: MusicProject, actions: MusicAction[], prompt: string): boolean {
  const composed = applyActionsToProject(project, actions, { userPrompt: prompt, recordHistory: false });
  const executed = executeAIPlan(project, actions, { userPrompt: prompt, recordHistory: false });
  const names = (candidate: MusicProject) => candidate.tracks.map((track) => track.name).sort();
  return JSON.stringify(names(composed)) === JSON.stringify(names(executed.project));
}

export function extraTracksOfType(before: MusicProject, after: MusicProject, type: Track['type']): Track[] {
  const beforeIds = new Set(before.tracks.map((track) => track.id));
  return after.tracks.filter((track) => !beforeIds.has(track.id) && track.type === type);
}

export function bassTrackCount(project: MusicProject): number {
  return project.tracks.filter((track) => track.type === 'bass').length;
}

export function plannedRange(actions: MusicAction[]): BarRange | undefined {
  return actions
    .map((action) => readAllowedBarRange(action.parameters as Record<string, unknown>))
    .find((range): range is BarRange => Boolean(range));
}

function claimsRhythmOrDrumTransform(parameters: Record<string, unknown>): boolean {
  const spec = parseMusicalTransformSpec(parameters);
  return Boolean(spec.rhythmic || spec.drum);
}

export function planClaimsStructuralTransform(actions: MusicAction[]): boolean {
  return actions.some((action) => claimsRhythmOrDrumTransform(action.parameters as Record<string, unknown>));
}

export function planClaimsDensityOrPattern(actions: MusicAction[]): boolean {
  return actions.some((action) => {
    const parameters = action.parameters as Record<string, unknown>;
    return typeof parameters.noteDensity === 'number'
      || typeof parameters.densityDelta === 'number'
      || typeof parameters.drumComplexity === 'number'
      || Boolean(parameters.drumPattern)
      || claimsRhythmOrDrumTransform(parameters);
  });
}

export function planClaimsIntensityOnly(actions: MusicAction[]): boolean {
  if (planClaimsDensityOrPattern(actions)) {
    return false;
  }
  return actions.some((action) => {
    const parameters = action.parameters as Record<string, unknown>;
    return typeof parameters.intensity === 'number' || typeof parameters.velocityDelta === 'number';
  });
}

export function rangeMidiMutation(
  before: MusicProject,
  after: MusicProject,
  range: BarRange
): { structureChanged: boolean; velocityChanged: boolean } {
  let structureChanged = false;
  let velocityChanged = false;
  for (const prev of before.tracks) {
    const next = after.tracks.find((track) => track.id === prev.id);
    if (!next) {
      continue;
    }
    const prevNotes = getTrackClips(prev).flatMap((clip) => (
      clip.notes
        .filter((entry) => noteInBarRange(entry.startTick, clip.startBar, range))
        .map((entry) => ({ pitch: entry.pitch, startTick: entry.startTick, velocity: entry.velocity }))
    ));
    const nextNotes = getTrackClips(next).flatMap((clip) => (
      clip.notes
        .filter((entry) => noteInBarRange(entry.startTick, clip.startBar, range))
        .map((entry) => ({ pitch: entry.pitch, startTick: entry.startTick, velocity: entry.velocity }))
    ));
    const structureKey = (notes: Array<{ pitch: number; startTick: number }>) =>
      JSON.stringify(notes.map((note) => `${note.pitch}:${note.startTick}`).sort());
    const fullKey = (notes: Array<{ pitch: number; startTick: number; velocity: number }>) =>
      JSON.stringify(notes.map((note) => `${note.pitch}:${note.startTick}:${note.velocity}`).sort());
    if (structureKey(prevNotes) !== structureKey(nextNotes)) {
      structureChanged = true;
    } else if (fullKey(prevNotes) !== fullKey(nextNotes)) {
      velocityChanged = true;
    }
  }
  return { structureChanged, velocityChanged };
}

export function densityClaimSatisfied(before: MusicProject, after: MusicProject, actions: MusicAction[]): boolean {
  const range = plannedRange(actions);
  if (!range) {
    return false;
  }
  return rangeMidiMutation(before, after, range).structureChanged;
}

export function intensityClaimSatisfied(before: MusicProject, after: MusicProject, actions: MusicAction[]): boolean {
  const range = plannedRange(actions) ?? { startBar: 1, endBar: (after.durationBars ?? 1) + 1 };
  const mutation = rangeMidiMutation(before, after, range);
  return mutation.structureChanged || mutation.velocityChanged;
}

export function sanitizeEvidenceForLog(evidence: CopilotEvalEvidence): Record<string, unknown> {
  return {
    prompt: evidence.prompt,
    routeKind: evidence.routeKind,
    status: evidence.status,
    invalidReason: evidence.invalidReason,
    provider: evidence.provider,
    model: evidence.model,
    contextFingerprint: evidence.contextFingerprint,
    mutationFingerprint: mutationFingerprint(evidence.stamped),
    scopeFingerprint: scopeFingerprint(evidence.stamped),
    contextualIntentChanged: evidence.contextualIntentChanged,
    instrumentIntentChanged: evidence.instrumentIntentChanged,
    clarificationApplied: evidence.clarificationApplied,
    keywordFills: evidence.keywordFills,
    rawActions: evidence.raw.actions,
    afterContextualActions: evidence.afterContextualIntent.actions,
    afterInstrumentActions: evidence.afterInstrumentIntent.actions,
    stampedActions: evidence.stamped,
    executedActions: evidence.executed,
    llmExplanation: evidence.llmExplanation,
    deltaLines: evidence.deltaLines,
  };
}
