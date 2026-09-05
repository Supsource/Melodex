import { describe, expect, it } from 'vitest';

import { getTrackClips } from '../src/common/tracks';
import { applyActionsToProject } from '../src/services/projectComposer';
import { summarizeProjectDelta } from '../src/services/projectDiffSummary';
import {
  compareMutationFingerprints,
  densityClaimSatisfied,
  intensityClaimSatisfied,
  mutationFingerprint,
  planClaimsDensityOrPattern,
  planClaimsIntensityOnly,
  planClaimsStructuralTransform,
  projectContextFingerprint,
  scopeFingerprint,
} from '../src/services/copilotBehavioralEval';
import { isDeterministicFallbackResponse } from '../src/services/aiInterpreter';
import { copilotEvalProjectA, copilotEvalProjectB } from './fixtures/copilotEvalProjects';

describe('copilot eval fixtures and fingerprints', () => {
  it('sends materially different chorus occupancy to the LLM for A vs B', () => {
    const a = projectContextFingerprint(copilotEvalProjectA());
    const b = projectContextFingerprint(copilotEvalProjectB());
    expect(a.chorusOccupantTypes).toEqual(['bass', 'drums', 'lead', 'piano']);
    expect(b.chorusOccupantTypes).toEqual(['bass', 'drums', 'lead', 'pads', 'percussion', 'piano', 'strings']);
    expect(JSON.stringify(a)).not.toEqual(JSON.stringify(b));
  });

  it('mutation fingerprint is RECIPE_SUSPECT for the same mutation targets', () => {
    const a = mutationFingerprint([{
      type: 'modify_section',
      parameters: { section: 'chorus', allocation: 'modify', allowedTrackIds: ['tr-piano', 'tr-bass', 'tr-drums'] },
    }]);
    const b = mutationFingerprint([{
      type: 'modify_section',
      parameters: {
        section: 'chorus',
        allocation: 'modify',
        allowedTrackIds: ['tr-piano', 'tr-bass', 'tr-drums'],
        protectTrackIds: ['tr-pads', 'tr-strings'],
      },
    }]);
    expect(compareMutationFingerprints(a, b)).toBe('RECIPE_SUSPECT');
  });

  it('scope fingerprint exposes different protection without calling that a new strategy', () => {
    const a = scopeFingerprint([{
      type: 'modify_section',
      parameters: { section: 'chorus', allowedTrackIds: ['tr-piano'], protectTrackIds: ['tr-melody'] },
    }]);
    const b = scopeFingerprint([{
      type: 'modify_section',
      parameters: { section: 'chorus', allowedTrackIds: ['tr-piano'], protectTrackIds: ['tr-melody', 'tr-pads'] },
    }]);
    expect(a.protectTrackIds).not.toEqual(b.protectTrackIds);
    expect(a.allowedTrackIds).toEqual(b.allowedTrackIds);
  });

  it('detects deterministic fallback responses', () => {
    expect(isDeterministicFallbackResponse({
      actions: [],
      affectedBars: [],
      affectedTracks: [],
      changes: [],
      explanation: 'x',
      provider: 'gemini',
      model: 'deterministic-fallback',
    })).toBe(true);
  });
});

describe('claimed vs actual musical mutation', () => {
  const range = { startBar: 9, endBar: 17, allowedBarRange: { startBar: 9, endBar: 17 } };

  it('does not treat an unused drumPattern as a realized density change', () => {
    const project = copilotEvalProjectA();
    const actions = [{
      type: 'modify_section' as const,
      parameters: { section: 'chorus', drumPattern: { kick: [0, 1.5], snare: [1, 3] }, ...range },
    }];
    expect(planClaimsDensityOrPattern(actions)).toBe(true);
    const after = applyActionsToProject(project, actions, { userPrompt: 'test', recordHistory: false });
    expect(densityClaimSatisfied(project, after, actions)).toBe(false);
  });

  it('treats rhythmicTransform as a structure claim', () => {
    const actions = [{
      type: 'modify_section' as const,
      parameters: {
        section: 'chorus',
        allowedTrackIds: ['tr-piano'],
        rhythmicTransform: { mode: 'subdivide', amount: 1 },
        ...range,
      },
    }];
    expect(planClaimsStructuralTransform(actions)).toBe(true);
    expect(planClaimsDensityOrPattern(actions)).toBe(true);
    expect(planClaimsIntensityOnly(actions)).toBe(false);
  });

  it('accepts velocity-only mutation when the plan only claims intensity', () => {
    const project = copilotEvalProjectA();
    const actions = [{
      type: 'modify_section' as const,
      parameters: { section: 'chorus', intensity: 0.95, ...range },
    }];
    expect(planClaimsIntensityOnly(actions)).toBe(true);
    const after = applyActionsToProject(project, actions, { userPrompt: 'test', recordHistory: false });
    expect(intensityClaimSatisfied(project, after, actions)).toBe(true);
    const delta = summarizeProjectDelta(project, after).join(' ');
    expect(delta).not.toMatch(/no structural changes/i);
  });
});

describe('summarizeProjectDelta musical signatures', () => {
  it('reports velocity-only clip edits instead of metadata-only', () => {
    const before = copilotEvalProjectA();
    const after = structuredClone(before);
    const drums = after.tracks.find((track) => track.id === 'tr-drums')!;
    const chorus = getTrackClips(drums).find((clip) => clip.sectionId === 'sec-chorus')!;
    chorus.notes = chorus.notes.map((note) => ({ ...note, velocity: 110 }));
    const lines = summarizeProjectDelta(before, after);
    expect(lines.join(' ')).toMatch(/Drums/i);
    expect(lines.join(' ')).not.toMatch(/no structural changes/i);
  });
});
