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
import { ensureSitarProposal } from './ensureSitarProposal';
import { ensureAcousticGuitarProposal } from './ensureAcousticGuitarProposal';
import { isSitarTrack, promptMentionsSitar } from '../music/generators/sitar';
import { promptMentionsAcousticGuitar } from '../music/generators/acousticGuitar';
import type { ResolvedMusicalAttachment } from '../common/musicalContext';
import { CLIP_NO_LONGER_AVAILABLE, explicitClipsFromResolved } from '../common/musicalContext';
import { currentUserRequestText, inferSectionTypeFromPrompt, unionConstraints, parseBarRangeFromPrompt, sectionBarRange, normalizeArrangementSection } from './scope';
import { getClipLength, getClipStartBar } from '../common/project';
import { getTrackClips } from '../common/tracks';
import type { MusicProject } from '../common/types';
import type { AffectedEditRegions, MusicalConstraint, EditPreview, MusicalEditProposal } from './types';
import { previewStatus, verifyConstraints } from './verify';
import { validatePatternApply } from './validatePatternApply';
import { bindProposalToExplicitClips, liveExplicitClips } from './explicitClips';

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

function hydrateSectionConstraints(
  constraints: MusicalConstraint[],
  project: MusicProject,
  prompt: string,
  proposal: MusicalEditProposal
): MusicalConstraint[] {
  const promptSection = inferSectionTypeFromPrompt(prompt, project);
  const scopeType = proposal.scope.sectionTypes?.[0];
  const scopeId = proposal.scope.sectionIds?.[0];
  return constraints.map((constraint) => {
    if (constraint.type !== 'ONLY_CHANGE_SECTION' && constraint.type !== 'KEEP_SECTION') {
      return constraint;
    }
    if (constraint.barRange && constraint.barRange.endBar > constraint.barRange.startBar) {
      return constraint;
    }
    const sectionType = normalizeArrangementSection(
      constraint.sectionType ?? promptSection ?? scopeType
    );
    const sectionId = constraint.sectionId ?? scopeId;
    const range = sectionBarRange(project, sectionType, sectionId);
    if (!range) {
      return constraint;
    }
    return {
      ...constraint,
      barRange: range,
      ...(sectionType ? { sectionType } : {}),
      ...(sectionId ? { sectionId } : {}),
    };
  });
}

export function mergeProposalConstraints(
  prompt: string,
  project: MusicProject,
  proposal: MusicalEditProposal
): MusicalEditProposal {
  const hard = extractConstraintsFromPrompt(prompt, project);
  const counterBars = counterMelodyOnlyBarRange(prompt);
  const wantsCounter = promptAsksForCounterMelody(prompt);
  const constraints = hydrateSectionConstraints(
    mergePlannerConstraints(hard, proposal.constraints ?? [], Boolean(counterBars)),
    project,
    prompt,
    proposal
  );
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
  const addingSitar = /\bsitar\b/i.test(text) && /\b(add(?:ing)?|put|create|insert)\b/i.test(text);
  const addingAcousticGuitar = promptMentionsAcousticGuitar(text)
    && /\b(add(?:ing)?|put|create|insert)\b/i.test(text);
  const hasUi = Boolean(
    (!addingSitar && !addingAcousticGuitar && ui.selectedTrackId)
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

  if ((!scope.trackIds || scope.trackIds.length === 0) && ui.selectedTrackId && !addingSitar && !addingAcousticGuitar) {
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
  const timelineExplicit = liveExplicitClips(project, explicitClipsFromResolved(attachments ?? []));
  const timelineRequested = (attachments ?? []).some((item) => item.source === 'timeline');
  if (timelineRequested && timelineExplicit.length === 0) {
    const isolatedMissing = cloneProject(project);
    return {
      proposal,
      proposalId: proposal.id ?? 'proposal',
      mutations: [],
      proposedProject: isolatedMissing,
      diff: { entries: [] },
      verification: [{
        constraint: { type: 'ONLY_CHANGE_CLIPS', clipIds: [] },
        status: 'FAILED',
        summary: CLIP_NO_LONGER_AVAILABLE
      }],
      status: 'invalid',
      compileError: CLIP_NO_LONGER_AVAILABLE,
      baseFingerprint: fingerprintProject(project),
      affected: EMPTY_AFFECTED
    };
  }

  const normalized = ensureAcousticGuitarProposal(
    ensureSitarProposal(
      ensureDrumKitSwap(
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
      ),
      project,
      requestText ?? ''
    ),
    project,
    requestText ?? ''
  );
  const bound = bindProposalToExplicitClips(requestText ?? '', normalized, timelineExplicit, project);
  const proposalId = bound.id ?? 'proposal';
  const baseFingerprint = fingerprintProject(project);
  const isolated = cloneProject(project);

  if (bound.needsClarification || bound.changes.length === 0) {
    return {
      proposal: bound,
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
    const mutations = compileProposal(bound, isolated);
    const proposedProject = applyMutations(isolated, mutations);
    if (promptMentionsSitar(requestText)) {
      console.log('[SitarProposal] preview', JSON.stringify({
        prompt: currentUserRequestText(requestText ?? ''),
        changes: bound.changes,
        mutations: mutations.map((mutation) => ({
          type: mutation.type,
          ...('trackId' in mutation ? { trackId: mutation.trackId } : {}),
          ...(mutation.type === 'generatePattern' ? {
            createTrack: mutation.createTrack ?? null,
            barRange: mutation.barRange,
          } : {}),
          ...(mutation.type === 'addTrack' ? {
            name: mutation.name,
            trackType: mutation.trackType,
            instrumentId: mutation.instrumentId ?? null,
            role: mutation.role ?? null,
          } : {}),
        })),
        sitarTracks: proposedProject.tracks.filter((track) => isSitarTrack(track)).map((track) => ({
          id: track.id,
          name: track.name,
          type: track.type,
          role: track.role ?? null,
          instrumentId: track.instrumentId ?? null,
          gmProgram: track.gmProgram ?? null,
        })),
      }));
    }
    const verification = [
      ...verifyConstraints(isolated, proposedProject, bound.constraints),
      ...validatePatternApply(isolated, proposedProject, mutations)
    ];
    const diff = diffProjects(isolated, proposedProject, mutations);
    const status = previewStatus(verification);
    if (status === 'invalid') {
      return {
        proposal: bound,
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
    const affected = deriveAffectedRegions(isolated, proposedProject, mutations, bound);
    if (!hasMeasuredMusicalChange(isolated, proposedProject, affected)) {
      return {
        proposal: {
          ...bound,
          needsClarification: true,
          clarificationQuestion:
            bound.clarificationQuestion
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
      proposal: bound,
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
      proposal: bound,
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
