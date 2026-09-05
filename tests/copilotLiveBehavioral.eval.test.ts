import { describe, expect, it } from 'vitest';

import {
  bassActionIsModify,
  bassTrackCount,
  composedEqualsExecuted,
  extraTracksOfType,
  hasCreateAllocation,
  hasFollowRelationship,
  melodyNotesEqual,
  notesBeforeRangeUnchanged,
  pianoNotesEqual,
  planClaimsDensityOrPattern,
  planClaimsIntensityOnly,
  planClaimsStructuralTransform,
  planTargetsChorus,
  plannedRange,
  compareMutationFingerprints,
  densityClaimSatisfied,
  intensityClaimSatisfied,
  mutationFingerprint,
  projectContextFingerprint,
  referencesPiano,
  runInterpretedEditEval,
  sanitizeEvidenceForLog,
  scopeFingerprint,
  sectionSignatures,
  signaturesEqual,
  stampedProtectsMelody,
  stringsNotesEqual,
} from '../src/services/copilotBehavioralEval';
import { COPILOT_EVAL_CORE_TRACK_IDS, copilotEvalProjectA, copilotEvalProjectB } from './fixtures/copilotEvalProjects';

const LIVE = Boolean(process.env.MELODEX_LIVE_LLM);
const TIMEOUT_MS = 180_000;

function requireValid(status: string, invalidReason?: string): void {
  if (status === 'invalid') {
    throw new Error(`Live eval INVALID: ${invalidReason ?? 'unknown'}. A real LLM provider is required.`);
  }
}

describe.skipIf(!LIVE)('copilot live behavioral evaluation', () => {
  it('TEST 1: Make the chorus feel bigger (invariants, not a recipe)', async () => {
    const project = copilotEvalProjectA();
    const introBefore = sectionSignatures(project, COPILOT_EVAL_CORE_TRACK_IDS, 'sec-intro');
    const evidence = await runInterpretedEditEval('Make the chorus feel bigger.', project);
    requireValid(evidence.status, evidence.invalidReason);
    console.log('[copilot-live] TEST 1', JSON.stringify(sanitizeEvidenceForLog(evidence), null, 2));
    expect(evidence.routeKind).toBe('delegate_llm');
    if (evidence.status === 'empty_no_execute') {
      expect(evidence.stamped).toHaveLength(0);
      expect(evidence.executedProject).toBeUndefined();
      return;
    }
    expect(evidence.executed.some((action) => action.type === 'create_song')).toBe(false);
    expect(planTargetsChorus(evidence.stamped)).toBe(true);
    const after = evidence.executedProject!;
    expect(signaturesEqual(introBefore, sectionSignatures(after, COPILOT_EVAL_CORE_TRACK_IDS, 'sec-intro'))).toBe(true);
    expect(composedEqualsExecuted(project, evidence.stamped, evidence.prompt)).toBe(true);
  }, TIMEOUT_MS);

  it('TEST 2: chorus bigger without changing melody', async () => {
    const project = copilotEvalProjectA();
    const introBefore = sectionSignatures(project, COPILOT_EVAL_CORE_TRACK_IDS, 'sec-intro');
    const evidence = await runInterpretedEditEval("Make the chorus bigger but don't change the melody.", project);
    requireValid(evidence.status, evidence.invalidReason);
    console.log('[copilot-live] TEST 2', JSON.stringify(sanitizeEvidenceForLog(evidence), null, 2));
    if (evidence.status === 'empty_no_execute') {
      expect(evidence.executedProject).toBeUndefined();
      return;
    }
    expect(planTargetsChorus(evidence.stamped)).toBe(true);
    expect(stampedProtectsMelody(evidence.stamped)).toBe(true);
    expect(melodyNotesEqual(project, evidence.executedProject!)).toBe(true);
    expect(signaturesEqual(introBefore, sectionSignatures(evidence.executedProject!, COPILOT_EVAL_CORE_TRACK_IDS, 'sec-intro'))).toBe(true);
    expect(evidence.deltaLines.join(' ').toLowerCase()).not.toMatch(/melody/);
  }, TIMEOUT_MS);

  it('TEST 3: bass supports piano — modify existing bass', async () => {
    const project = copilotEvalProjectA();
    const evidence = await runInterpretedEditEval('Make the bass support the piano more.', project);
    requireValid(evidence.status, evidence.invalidReason);
    console.log('[copilot-live] TEST 3', JSON.stringify(sanitizeEvidenceForLog(evidence), null, 2));
    if (evidence.status === 'empty_no_execute') {
      expect(evidence.executedProject).toBeUndefined();
      return;
    }
    expect(bassTrackCount(evidence.executedProject!)).toBe(1);
    expect(bassActionIsModify(evidence.stamped)).toBe(true);
    expect(referencesPiano(evidence.stamped)).toBe(true);
    expect(evidence.stamped.some((action) => Boolean(action.parameters.relationship))).toBe(true);
    expect(pianoNotesEqual(project, evidence.executedProject!)).toBe(true);
  }, TIMEOUT_MS);

  it('TEST 4: create strings following piano in chorus', async () => {
    const project = copilotEvalProjectB();
    const introBefore = sectionSignatures(project, COPILOT_EVAL_CORE_TRACK_IDS, 'sec-intro');
    const evidence = await runInterpretedEditEval(
      'Add another layer of strings following the piano in the chorus.',
      project
    );
    requireValid(evidence.status, evidence.invalidReason);
    console.log('[copilot-live] TEST 4', JSON.stringify(sanitizeEvidenceForLog(evidence), null, 2));
    if (evidence.status === 'empty_no_execute') {
      expect(evidence.executedProject).toBeUndefined();
      return;
    }
    expect(hasCreateAllocation(evidence.stamped)).toBe(true);
    expect(hasFollowRelationship(evidence.stamped)).toBe(true);
    expect(referencesPiano(evidence.stamped)).toBe(true);
    expect(planTargetsChorus(evidence.stamped)).toBe(true);
    expect(extraTracksOfType(project, evidence.executedProject!, 'strings').length).toBeGreaterThanOrEqual(1);
    expect(stringsNotesEqual(project, evidence.executedProject!)).toBe(true);
    expect(signaturesEqual(introBefore, sectionSignatures(evidence.executedProject!, COPILOT_EVAL_CORE_TRACK_IDS, 'sec-intro'))).toBe(true);
  }, TIMEOUT_MS);

  it('TEST 5: second half tension — explicit range, first half unchanged', async () => {
    const project = copilotEvalProjectA();
    const evidence = await runInterpretedEditEval('Make the second half build more tension.', project);
    requireValid(evidence.status, evidence.invalidReason);
    console.log('[copilot-live] TEST 5', JSON.stringify(sanitizeEvidenceForLog(evidence), null, 2));
    if (evidence.status === 'empty_no_execute') {
      expect(evidence.executedProject).toBeUndefined();
      return;
    }
    const range = plannedRange(evidence.stamped);
    expect(range).toBeDefined();
    expect(evidence.executed.some((action) => action.type === 'create_song')).toBe(false);
    expect(notesBeforeRangeUnchanged(project, evidence.executedProject!, range!)).toBe(true);
    if (planClaimsStructuralTransform(evidence.stamped) || planClaimsDensityOrPattern(evidence.stamped)) {
      expect(densityClaimSatisfied(project, evidence.executedProject!, evidence.stamped)).toBe(true);
    } else if (planClaimsIntensityOnly(evidence.stamped)) {
      expect(intensityClaimSatisfied(project, evidence.executedProject!, evidence.stamped)).toBe(true);
      expect(evidence.deltaLines.join(' ')).not.toMatch(/no structural changes/i);
    }
  }, TIMEOUT_MS);

  it('TEST 6: do something with this — clarification, no mutation', async () => {
    const project = copilotEvalProjectA();
    const snapshot = JSON.stringify(project);
    const evidence = await runInterpretedEditEval('Do something with this.', project);
    requireValid(evidence.status, evidence.invalidReason);
    console.log('[copilot-live] TEST 6', JSON.stringify(sanitizeEvidenceForLog(evidence), null, 2));
    expect(evidence.stamped).toHaveLength(0);
    expect(evidence.status).toBe('empty_no_execute');
    expect(evidence.executedProject).toBeUndefined();
    expect(JSON.stringify(project)).toBe(snapshot);
    expect(evidence.llmExplanation).toMatch(/more specific/i);
  }, TIMEOUT_MS);

  it('TEST 8: conversational follow-up on the committed project', async () => {
    const original = copilotEvalProjectA();
    const first = await runInterpretedEditEval('Make the second half build more tension.', original);
    requireValid(first.status, first.invalidReason);
    console.log('[copilot-live] TEST 8 turn 1', JSON.stringify(sanitizeEvidenceForLog(first), null, 2));
    if (first.status === 'empty_no_execute' || !first.executedProject) {
      expect(first.executed).toHaveLength(0);
      return;
    }
    expect(first.executed.some((action) => action.type === 'create_song')).toBe(false);
    expect(JSON.stringify(first.executedProject)).not.toEqual(JSON.stringify(original));

    const intermediate = first.executedProject;
    const followUp = {
      recentTurns: [
        { role: 'user' as const, content: 'Make the second half build more tension.' },
        { role: 'assistant' as const, content: first.llmExplanation.slice(0, 220) },
      ],
      lastAffectedTracks: first.raw.affectedTracks ?? [],
      lastAssistantProposal: first.llmExplanation,
      lastAppliedDelta: first.deltaLines,
      lastScopeLabel: 'second half',
    };
    const second = await runInterpretedEditEval(
      'Too much. Keep the drums, but make the piano carry more of the tension.',
      intermediate,
      { followUp }
    );
    requireValid(second.status, second.invalidReason);
    console.log('[copilot-live] TEST 8 turn 2', JSON.stringify(sanitizeEvidenceForLog(second), null, 2));
    if (second.status === 'empty_no_execute' || !second.executedProject) {
      expect(second.executed).toHaveLength(0);
      return;
    }
    expect(second.executed.some((action) => action.type === 'create_song')).toBe(false);
    const drumsSig = (project: typeof original) => JSON.stringify(
      project.tracks.find((track) => track.id === 'tr-drums')?.midiData?.clips ?? []
    );
    expect(drumsSig(intermediate)).not.toEqual(drumsSig(original));
    expect(drumsSig(second.executedProject)).not.toEqual(drumsSig(original));
    expect(pianoNotesEqual(intermediate, second.executedProject)).toBe(false);
    expect(melodyNotesEqual(original, second.executedProject)).toBe(true);
    expect(JSON.stringify(second.executedProject)).not.toEqual(JSON.stringify(original));
    expect(JSON.stringify(second.executedProject)).not.toEqual(JSON.stringify(intermediate));
  }, TIMEOUT_MS);

  it('A/B: same prompt, report context sensitivity (do not fail on identical plans)', async () => {
    const projectA = copilotEvalProjectA();
    const projectB = copilotEvalProjectB();
    const contextA = projectContextFingerprint(projectA);
    const contextB = projectContextFingerprint(projectB);
    expect(JSON.stringify(contextA)).not.toEqual(JSON.stringify(contextB));

    const evidenceA = await runInterpretedEditEval('Make the chorus feel bigger.', projectA);
    const evidenceB = await runInterpretedEditEval('Make the chorus feel bigger.', projectB);
    requireValid(evidenceA.status, evidenceA.invalidReason);
    requireValid(evidenceB.status, evidenceB.invalidReason);

    const mutationA = mutationFingerprint(evidenceA.stamped);
    const mutationB = mutationFingerprint(evidenceB.stamped);
    const scopeA = scopeFingerprint(evidenceA.stamped);
    const scopeB = scopeFingerprint(evidenceB.stamped);
    const label = compareMutationFingerprints(mutationA, mutationB);
    console.log('[copilot-live] A/B', JSON.stringify({
      contextA,
      contextB,
      mutationA,
      mutationB,
      scopeA,
      scopeB,
      sensitivity: label,
      keywordFillsA: evidenceA.keywordFills,
      keywordFillsB: evidenceB.keywordFills,
    }, null, 2));
    expect(label === 'CONTEXT_SENSITIVE' || label === 'RECIPE_SUSPECT').toBe(true);
  }, TIMEOUT_MS);
});
