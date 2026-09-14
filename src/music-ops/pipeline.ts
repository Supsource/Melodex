import { applyMutations } from './apply';
import { compileProposal, CompileProposalError } from './compile';
import {
  counterMelodyOnlyBarRange,
  extractConstraintsFromPrompt,
  promptAsksForCounterMelody
} from './constraints';
import { deriveAffectedRegions } from './affected';
import { diffProjects } from './diff';
import { fingerprintProject } from './fingerprint';
import { cloneProject } from './notes';
import { normalizePlannerChanges } from './normalizePlannerChanges';
import { ensureFixNoteRewrite } from './ensureFixNoteRewrite';
import { ensureClipResize } from './ensureClipResize';
import { ensureAttachedClipReplace, ensureDrumKitSwap } from './ensureTrackReplace';
import type { ResolvedMusicalAttachment } from '../common/musicalContext';
import { currentUserRequestText, inferSectionTypeFromPrompt, unionConstraints, parseBarRangeFromPrompt, sectionBarRange } from './scope';
import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MusicProject } from '../common/types';
import type { AffectedEditRegions, MusicalConstraint, EditPreview, MusicalEditProposal } from './types';
import { previewStatus, verifyConstraints } from './verify';
import { validatePatternApply } from './validatePatternApply';

const EMPTY_AFFECTED: AffectedEditRegions = {
  trackIds: [],
  sectionIds: [],
  clipIds: [],
  clipIdsAdded: [],
  clipIdsRemoved: [],
  clipIdsModified: [],
  barRange: null
};

function mergePlannerConstraints(
  hard: MusicalConstraint[],
  planner: MusicalConstraint[],
  dropAllOnlyBars: boolean
): MusicalConstraint[] {
  const hardKeepTypes = new Set(
    hard.filter((constraint) => constraint.type.startsWith('KEEP_')).map((constraint) => constraint.type)
  );
  const hardHasOnlyBars = hard.some((constraint) => constraint.type === 'ONLY_CHANGE_BARS');
  const extras: MusicalConstraint[] = [];
  for (const item of planner) {
    if (item.type === 'ONLY_CHANGE_BARS') {
      if (dropAllOnlyBars || hardHasOnlyBars) {
        continue;
      }
      extras.push(item);
      continue;
    }
    if (item.type.startsWith('KEEP_')) {
      if (!hardKeepTypes.has(item.type)) {
        continue;
      }
      continue;
    }
    extras.push(item);
  }
  return unionConstraints(hard, extras);
}

export function mergeProposalConstraints(
  prompt: string,
  project: MusicProject,
  proposal: MusicalEditProposal
): MusicalEditProposal {
  const hard = extractConstraintsFromPrompt(prompt, project);
  const counterBars = counterMelodyOnlyBarRange(prompt);
  const wantsCounter = promptAsksForCounterMelody(prompt);
  const constraints = mergePlannerConstraints(hard, proposal.constraints ?? [], Boolean(counterBars));
  const parsedBars = parseBarRangeFromPrompt(prompt);
  const sectionType = inferSectionTypeFromPrompt(prompt, project);
  const sectionRange = sectionType ? sectionBarRange(project, sectionType) : undefined;
  const changes = proposal.changes
    .filter((change) => change.kind !== 'addCounterMelody' || wantsCounter)
    .map((change) => {
      if (change.kind === 'addCounterMelody' && counterBars && !change.barRange) {
        return { ...change, barRange: counterBars };
      }
      if (change.kind === 'generatePattern' && !change.barRange) {
        if (parsedBars) {
          return { ...change, barRange: parsedBars };
        }
        if (sectionRange) {
          const namedSection = change.sectionType ?? sectionType;
          return namedSection
            ? { ...change, barRange: sectionRange, sectionType: namedSection }
            : { ...change, barRange: sectionRange };
        }
      }
      return change;
    });
  return {
    ...proposal,
    constraints,
    changes
  };
}

export function mergeUiSelectionIntoProposal(
  prompt: string,
  proposal: MusicalEditProposal,
  ui: {
    project?: MusicProject;
    selectedTrackId?: string | null;
    selectedClipIds?: string[];
    focusedSectionId?: string | null;
    playbackLoop?: { startBar: number; endBar: number } | null;
  }
): MusicalEditProposal {
  const text = currentUserRequestText(prompt);
  const namedSection = inferSectionTypeFromPrompt(prompt, ui.project);
  const promptHasBars = Boolean(parseBarRangeFromPrompt(prompt));
  const promptHasScope = Boolean(
    namedSection
    || promptHasBars
    || proposal.scope.barRange
    || (proposal.scope.sectionTypes && proposal.scope.sectionTypes.length > 0)
    || (proposal.scope.trackIds && proposal.scope.trackIds.length > 0)
  );
  const refersToThis = /\b(this|here|selection|selected)\b/i.test(text);
  const hasUi = Boolean(
    ui.selectedTrackId
    || (ui.selectedClipIds && ui.selectedClipIds.length > 0)
    || ui.focusedSectionId
    || ui.playbackLoop
  );
  if (promptHasScope && !refersToThis) {
    return proposal;
  }
  if (!refersToThis && !hasUi) {
    return proposal;
  }

  const scope = { ...proposal.scope };
  const constraints = [...(proposal.constraints ?? [])];

  if (!scope.barRange && ui.playbackLoop) {
    scope.barRange = ui.playbackLoop;
    if (!constraints.some((constraint) => constraint.type === 'ONLY_CHANGE_BARS')) {
      constraints.push({ type: 'ONLY_CHANGE_BARS', barRange: ui.playbackLoop });
    }
  }

  const clipIds = ui.selectedClipIds ?? [];
  if ((!scope.trackIds || scope.trackIds.length === 0) && clipIds.length > 0 && ui.project) {
    const trackIds: string[] = [];
    const ranges: { startBar: number; endBar: number }[] = [];
    for (const track of ui.project.tracks) {
      for (const clip of getTrackClips(track)) {
        if (!clipIds.includes(clip.id)) {
          continue;
        }
        trackIds.push(track.id);
        const start = getClipStartBar(clip);
        ranges.push({ startBar: start, endBar: start + Math.max(1, getClipLength(clip)) });
      }
    }
    if (trackIds.length > 0) {
      scope.trackIds = [...new Set(trackIds)];
      if (!scope.barRange && ranges.length > 0 && !ui.playbackLoop) {
        scope.barRange = {
          startBar: Math.min(...ranges.map((range) => range.startBar)),
          endBar: Math.max(...ranges.map((range) => range.endBar))
        };
      }
      const onlyTrackId = scope.trackIds[0];
      if (onlyTrackId && scope.trackIds.length === 1 && !constraints.some((constraint) => constraint.type === 'ONLY_CHANGE_TRACK')) {
        constraints.push({ type: 'ONLY_CHANGE_TRACK', trackId: onlyTrackId });
      }
    }
  }

  if ((!scope.sectionIds || scope.sectionIds.length === 0) && !scope.barRange && ui.focusedSectionId) {
    scope.sectionIds = [ui.focusedSectionId];
    if (!constraints.some((constraint) => constraint.type === 'ONLY_CHANGE_SECTION')) {
      constraints.push({ type: 'ONLY_CHANGE_SECTION', sectionId: ui.focusedSectionId });
    }
  }

  if ((!scope.trackIds || scope.trackIds.length === 0) && ui.selectedTrackId) {
    scope.trackIds = [ui.selectedTrackId];
    if (!constraints.some((constraint) => constraint.type === 'ONLY_CHANGE_TRACK')) {
      constraints.push({ type: 'ONLY_CHANGE_TRACK', trackId: ui.selectedTrackId });
    }
  }

  return { ...proposal, scope, constraints };
}

export function hasMeasuredMusicalChange(
  before: MusicProject,
  after: MusicProject,
  affected: AffectedEditRegions
): boolean {
  if (fingerprintProject(before) !== fingerprintProject(after)) {
    return true;
  }
  return affected.clipIds.length > 0 || affected.trackIds.length > 0;
}

export function previewMusicalEdit(
  project: MusicProject,
  proposal: MusicalEditProposal,
  requestText?: string,
  attachments?: readonly ResolvedMusicalAttachment[]
): EditPreview {
  const normalized = ensureDrumKitSwap(
    ensureAttachedClipReplace(
      ensureClipResize(
        ensureFixNoteRewrite(
          normalizePlannerChanges(proposal),
          project,
          requestText ?? ''
        ),
        project,
        requestText ?? ''
      ),
      project,
      requestText ?? '',
      attachments ?? []
    ),
    project,
    requestText ?? ''
  );
  const proposalId = normalized.id ?? 'proposal';
  const baseFingerprint = fingerprintProject(project);
  const isolated = cloneProject(project);

  if (normalized.needsClarification || normalized.changes.length === 0) {
    return {
      proposal: normalized,
      proposalId,
      mutations: [],
      proposedProject: isolated,
      diff: { entries: [] },
      verification: [],
      status: 'clarification',
      baseFingerprint,
      affected: EMPTY_AFFECTED
    };
  }

  try {
    const mutations = compileProposal(normalized, isolated);
    const proposedProject = applyMutations(isolated, mutations);
    const verification = [
      ...verifyConstraints(isolated, proposedProject, normalized.constraints),
      ...validatePatternApply(isolated, proposedProject, mutations)
    ];
    const diff = diffProjects(isolated, proposedProject, mutations);
    const status = previewStatus(verification);
    if (status === 'invalid') {
      return {
        proposal: normalized,
        proposalId,
        mutations,
        proposedProject,
        diff,
        verification,
        status,
        baseFingerprint,
        affected: EMPTY_AFFECTED
      };
    }
    const affected = deriveAffectedRegions(isolated, proposedProject, mutations, normalized);
    if (!hasMeasuredMusicalChange(isolated, proposedProject, affected)) {
      return {
        proposal: {
          ...normalized,
          needsClarification: true,
          clarificationQuestion:
            normalized.clarificationQuestion
            ?? 'Nothing in that range changed. Select clips or describe a different section or track.'
        },
        proposalId,
        mutations: [],
        proposedProject: cloneProject(project),
        diff: { entries: [] },
        verification,
        status: 'clarification',
        baseFingerprint,
        affected: EMPTY_AFFECTED
      };
    }
    return {
      proposal: normalized,
      proposalId,
      mutations,
      proposedProject,
      diff,
      verification,
      status,
      baseFingerprint,
      affected
    };
  } catch (error) {
    const message = error instanceof CompileProposalError ? error.message : error instanceof Error ? error.message : 'Compile failed';
    return {
      proposal: normalized,
      proposalId,
      mutations: [],
      proposedProject: isolated,
      diff: { entries: [] },
      verification: [{
        constraint: { type: 'KEEP_STRUCTURE' },
        status: 'FAILED',
        summary: message
      }],
      status: 'invalid',
      compileError: message,
      baseFingerprint,
      affected: EMPTY_AFFECTED
    };
  }
}
