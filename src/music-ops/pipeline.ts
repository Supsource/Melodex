import { applyMutations } from './apply';
import { compileProposal, CompileProposalError } from './compile';
import {
  counterMelodyOnlyBarRange,
  extractConstraintsFromPrompt,
  promptAsksForCounterMelody
} from './constraints';
import { diffProjects } from './diff';
import { unionConstraints, parseBarRangeFromPrompt } from './scope';
import type { MusicProject } from '../common/types';
import type { MusicalConstraint, EditPreview, MusicalEditProposal } from './types';
import { previewStatus, verifyConstraints } from './verify';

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
  const changes = proposal.changes
    .filter((change) => change.kind !== 'addCounterMelody' || wantsCounter)
    .map((change) => {
      if (change.kind === 'addCounterMelody' && counterBars && !change.barRange) {
        return { ...change, barRange: counterBars };
      }
      if (change.kind === 'generatePattern' && !change.barRange && parsedBars) {
        return { ...change, barRange: parsedBars };
      }
      return change;
    });
  return {
    ...proposal,
    constraints,
    changes
  };
}

export function previewMusicalEdit(project: MusicProject, proposal: MusicalEditProposal): EditPreview {
  try {
    const mutations = compileProposal(proposal, project);
    const proposedProject = applyMutations(project, mutations);
    const verification = verifyConstraints(project, proposedProject, proposal.constraints);
    const diff = diffProjects(project, proposedProject, mutations);
    return {
      proposal,
      mutations,
      proposedProject,
      diff,
      verification,
      status: previewStatus(verification)
    };
  } catch (error) {
    const message = error instanceof CompileProposalError ? error.message : error instanceof Error ? error.message : 'Compile failed';
    return {
      proposal,
      mutations: [],
      proposedProject: project,
      diff: { entries: [] },
      verification: [{
        constraint: { type: 'KEEP_STRUCTURE' },
        status: 'FAILED',
        summary: message
      }],
      status: 'invalid',
      compileError: message
    };
  }
}
