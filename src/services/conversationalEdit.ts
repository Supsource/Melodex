import type { AIResponse, ChatMessage, MusicAction, MusicProject } from '../common/types';
import { readAllowedBarRange, readStringList } from './editPlan';
import { changedTrackNames } from './chatSession';
import { summarizeProjectDelta } from './projectDiffSummary';

export interface CompactEditScope {
  trackNames: string[];
  startBar?: number;
  endBar?: number;
  protectTrackNames: string[];
  protectRoles: string[];
}

export function compactEditScopeFromActions(actions: MusicAction[], project: MusicProject): CompactEditScope {
  const trackIds = unique(actions.flatMap((action) => (
    readStringList(action.parameters as Record<string, unknown>, 'allowedTrackIds')
  )));
  const named = unique(actions.flatMap((action) => {
    const parameters = action.parameters as Record<string, unknown>;
    return [parameters.trackName, parameters.trackId]
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
  }));
  const trackNames = unique([
    ...trackIds.map((id) => project.tracks.find((track) => track.id === id)?.name ?? id),
    ...named.map((name) => project.tracks.find((track) => track.id === name)?.name ?? name),
  ]);
  const protectIds = unique(actions.flatMap((action) => (
    readStringList(action.parameters as Record<string, unknown>, 'protectTrackIds')
  )));
  const range = actions
    .map((action) => readAllowedBarRange(action.parameters as Record<string, unknown>))
    .find((entry) => Boolean(entry));
  return {
    trackNames,
    ...(range ? { startBar: range.startBar, endBar: range.endBar } : {}),
    protectTrackNames: unique(protectIds.map((id) => (
      project.tracks.find((track) => track.id === id)?.name ?? id
    ))),
    protectRoles: unique(actions.flatMap((action) => (
      readStringList(action.parameters as Record<string, unknown>, 'protectRoles')
    ))),
  };
}

export function formatCompactScope(scope: CompactEditScope | undefined): string {
  if (!scope) {
    return '(none)';
  }
  const tracks = scope.trackNames.length > 0 ? scope.trackNames.join(', ') : '(unspecified)';
  const bars = typeof scope.startBar === 'number' && typeof scope.endBar === 'number'
    ? `${scope.startBar}–${scope.endBar - 1}`
    : '(unspecified)';
  const protect = [...scope.protectTrackNames, ...scope.protectRoles].join(', ') || '(none)';
  return `tracks: ${tracks}; bars: ${bars}; keep unchanged: ${protect}`;
}

export function userFacingProposalText(response: AIResponse, project: MusicProject): string {
  const explanation = (response.explanation?.trim() || 'I can apply a bounded musical edit.').replace(/\s+/g, ' ');
  const scope = compactEditScopeFromActions(response.actions, project);
  const unchanged: string[] = [];
  if (scope.protectRoles.some((role) => role === 'melody' || role === 'lead')) {
    unchanged.push('the melody');
  }
  for (const name of scope.protectTrackNames) {
    if (!unchanged.some((entry) => entry.toLowerCase().includes(name.toLowerCase()))) {
      unchanged.push(name);
    }
  }
  if (unchanged.length === 0) {
    return explanation;
  }
  const keep = `Keep ${unchanged.join(', ')} unchanged.`;
  return explanation.includes(keep) ? explanation : `${explanation.replace(/\.*$/, '.')} ${keep}`;
}

export function shouldPreviewBeforeCommit(project: MusicProject, actions: MusicAction[]): boolean {
  if (project.tracks.length === 0) {
    return false;
  }
  if (actions.some((action) => action.type === 'create_song' || action.type === 'generate_instrument')) {
    return false;
  }
  return actions.length > 0;
}

export function finalizeAppliedMessage(input: {
  llmExplanation: string;
  claimedTracks: string[];
  before: MusicProject;
  after: MusicProject;
}): { content: string; projectDiffSummary: string[] } {
  const projectDiffSummary = summarizeProjectDelta(input.before, input.after);
  const changed = new Set(changedTrackNames(input.before, input.after).map((name) => name.toLowerCase()));
  const claimedButUnchanged = input.claimedTracks.filter((name) => !changed.has(name.toLowerCase()));
  if (projectDiffSummary.length === 0) {
    return {
      content: 'Nothing musical changed.',
      projectDiffSummary: [],
    };
  }
  const warning = claimedButUnchanged.length > 0
    ? `\n\nI did not change ${claimedButUnchanged.join(', ')}.`
    : '';
  return {
    content: `Applied:\n${projectDiffSummary.map((line) => `• ${line}`).join('\n')}${warning}`,
    projectDiffSummary,
  };
}

export function lastAppliedAssistant(messages: ChatMessage[]): ChatMessage | undefined {
  return [...messages].reverse().find((message) => (
    message.role === 'assistant'
    && Boolean(message.projectDiffSummary && message.projectDiffSummary.length > 0)
    && !message.pendingApply
  ));
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))];
}
