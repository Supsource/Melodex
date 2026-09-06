import type { AIResponse, ChatMessage, MusicAction, MusicProject, Track } from '../common/types';
import { getTrackClips } from '../common/tracks';

export const WELCOME_CHAT_MESSAGE_ID = 'assistant-welcome';

export interface FollowUpTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface FollowUpContext {
  recentTurns: FollowUpTurn[];
  lastAffectedTracks: string[];
  lastAssistantProposal?: string;
  lastAppliedDelta?: string[];
  lastScopeLabel?: string;
}

const CONTENT_TRUNCATE = 220;
const CAPABILITY_HINT_MARKER = 'Here is what I can do from chat';

export function shouldResetChatOnProjectCommit(): false {
  return false;
}

export function shouldResetCopilotOnProjectCommit(): false {
  return false;
}

export function chatMessagesAfterProjectCommit(messages: ChatMessage[]): ChatMessage[] {
  return messages;
}

export function sessionResetChatMessages(welcome: ChatMessage[]): ChatMessage[] {
  return welcome.map((message) => ({ ...message }));
}

export function isPersistedChatRole(role: ChatMessage['role']): boolean {
  return role === 'user' || role === 'assistant' || role === 'system';
}

export function loadingFlagsAreNotChatMessages(
  flags: { isGenerating: boolean; generationStage: string }
): boolean {
  return typeof flags.isGenerating === 'boolean' && typeof flags.generationStage === 'string';
}

export function assistantFailureContent(errorMessage: string): string {
  return `${errorMessage}\n\nNothing was changed in your project.`;
}

export function isAutomaticCapabilityResponse(text: string): boolean {
  return text.includes(CAPABILITY_HINT_MARKER);
}

export function cloneProjectSnapshot<T>(value: T): T {
  return structuredClone(value);
}

export function restoreProjectFromSnapshot<T>(snapshot: T): T {
  return structuredClone(snapshot);
}

export function changedTrackNames(before: MusicProject, after: MusicProject): string[] {
  const previous = new Map(before.tracks.map((track) => [track.id, track]));
  const names: string[] = [];
  for (const track of after.tracks) {
    const prior = previous.get(track.id);
    if (!prior) {
      names.push(track.name);
      continue;
    }
    if (JSON.stringify(serializeTrackForDelta(prior)) !== JSON.stringify(serializeTrackForDelta(track))) {
      names.push(track.name);
    }
  }
  return names;
}

function serializeTrackForDelta(track: Track): unknown {
  return {
    name: track.name,
    volume: track.volume,
    pan: track.pan,
    muted: track.muted,
    intensity: track.midiData?.intensity,
    clips: getTrackClips(track).map((clip) => ({
      id: clip.id,
      sectionId: clip.sectionId,
      notes: clip.notes.map((note) => ({
        id: note.id,
        pitch: note.pitch,
        startTick: note.startTick,
        velocity: note.velocity,
      })),
    })),
  };
}

export function appendChatTurn(
  messages: ChatMessage[],
  role: ChatMessage['role'],
  content: string,
  extra: Partial<ChatMessage> = {}
): ChatMessage[] {
  return [
    ...messages,
    {
      id: extra.id ?? `msg-${role}-${messages.length}`,
      role,
      content,
      createdAt: extra.createdAt ?? '2020-01-01T00:00:00.000Z',
      ...extra,
    },
  ];
}

export function buildFollowUpContext(messages: ChatMessage[], currentPrompt: string): FollowUpContext {
  const prior = dropCurrentUserTurn(messages, currentPrompt);
  const lastUser = [...prior].reverse().find((message) => message.role === 'user');
  const lastApplied = [...prior].reverse().find((message) => (
    message.role === 'assistant'
    && message.id !== WELCOME_CHAT_MESSAGE_ID
    && message.pendingApply !== true
  ));
  const lastAssistantProposalSource = lastApplied ?? [...prior].reverse().find((message) => (
    message.role === 'assistant'
    && message.id !== WELCOME_CHAT_MESSAGE_ID
    && message.pendingApply !== true
  ));
  const recentTurns: FollowUpTurn[] = [];
  if (lastUser) {
    recentTurns.push({ role: 'user', content: truncateContent(lastUser.content) });
  }
  if (lastAssistantProposalSource) {
    recentTurns.push({ role: 'assistant', content: truncateContent(lastAssistantProposalSource.content) });
  }
  return {
    recentTurns,
    lastAffectedTracks: uniqueNames(lastApplied?.affectedTracks ?? []),
    lastAssistantProposal: lastAssistantProposalSource
      ? truncateContent(lastAssistantProposalSource.explanation ?? lastAssistantProposalSource.content)
      : '',
    lastAppliedDelta: (lastApplied?.projectDiffSummary ?? []).slice(0, 6),
    lastScopeLabel: formatFollowUpScope(lastApplied?.editScope),
  };
}

export function extractCurrentUserRequest(prompt: string): string {
  const marker = 'Current user request:\n';
  const index = prompt.lastIndexOf(marker);
  return index >= 0 ? prompt.slice(index + marker.length) : prompt;
}

export function composeInterpreterUserPrompt(userPrompt: string, followUp: FollowUpContext): string {
  const lastAppliedDelta = followUp.lastAppliedDelta ?? [];
  const lastAssistantProposal = followUp.lastAssistantProposal ?? '';
  if (
    followUp.lastAffectedTracks.length === 0
    && followUp.recentTurns.length === 0
    && lastAppliedDelta.length === 0
    && !lastAssistantProposal
  ) {
    return userPrompt;
  }
  const tracks = followUp.lastAffectedTracks.length > 0
    ? followUp.lastAffectedTracks.join(', ')
    : '(none)';
  const turns = followUp.recentTurns
    .map((turn) => `- ${turn.role}: ${turn.content}`)
    .join('\n');
  const delta = lastAppliedDelta.length > 0
    ? lastAppliedDelta.map((line) => `- ${line}`).join('\n')
    : '- (none)';
  return [
    'HISTORY (already applied to the current project). Do not repeat these as changes.',
    'Do not copy historical bar ranges or KEEP_* into the new proposal constraints.',
    'Occupancy lives on the current MusicProject tracks. History is context only.',
    `lastAffectedTracks: ${tracks}`,
    `lastAssistantProposal: ${lastAssistantProposal || '(none)'}`,
    'lastAppliedDelta:',
    delta,
    `lastScope: ${followUp.lastScopeLabel || '(none)'}`,
    'recentTurns:',
    turns.length > 0 ? turns : '- (none)',
    'Rules: Follow-ups like "those strings" refer to lastAffectedTracks unless the user names another track. Continuation words such as "more", "too much", or "keep that" refer to lastAppliedDelta and the CURRENT project occupancy. The current project in this request is authoritative. The CURRENT REQUEST below is the only source of constraints and changes.',
    '',
    'Current user request:',
    userPrompt,
  ].join('\n');
}

export function looksLikeSofterFollowUp(prompt: string): boolean {
  return /\b(softer|quieter|gentler|dampen|lower the (volume|velocity|dynamics))\b/i.test(prompt);
}

export function resolveFollowUpTrackName(
  prompt: string,
  project: MusicProject,
  lastAffectedTracks: string[]
): string | null {
  if (/\bstrings?\b/i.test(prompt)) {
    const stringsLike = project.tracks.filter((track) => isStringsLikeTrack(track));
    if (stringsLike.length === 0) {
      return null;
    }
    const exactRemembered = lastAffectedTracks
      .map((name) => project.tracks.find((track) => track.name.toLowerCase() === name.trim().toLowerCase()))
      .filter((track): track is Track => Boolean(track && isStringsLikeTrack(track)));
    if (exactRemembered.length > 0) {
      return newestLayer(exactRemembered).name;
    }
    if (
      lastAffectedTracks.some((name) => /strings?/i.test(name)) ||
      /\b(those|that|them)\b/i.test(prompt)
    ) {
      return newestLayer(stringsLike).name;
    }
    return newestLayer(stringsLike).name;
  }

  const resolvedFromMemory = lastAffectedTracks
    .map((name) => matchProjectTrack(project, name))
    .filter((track): track is Track => Boolean(track));
  if (resolvedFromMemory.length > 0) {
    return newestLayer(resolvedFromMemory).name;
  }

  return null;
}

export function applyFollowUpIntent(
  prompt: string,
  currentProject: MusicProject,
  followUp: FollowUpContext,
  response: AIResponse
): AIResponse {
  const request = extractCurrentUserRequest(prompt);
  if (!looksLikeSofterFollowUp(request) || currentProject.tracks.length === 0) {
    return response;
  }

  const trackName = resolveFollowUpTrackName(request, currentProject, followUp.lastAffectedTracks);
  if (!trackName) {
    return response;
  }

  const track = currentProject.tracks.find((entry) => entry.name === trackName);
  if (!track) {
    return response;
  }

  const volume = typeof track.volume === 'number' ? track.volume - 8 : -12;
  const action: MusicAction = {
    type: 'adjust_track',
    parameters: {
      trackName,
      intensity: 0.28,
      velocityScale: 0.62,
      volume,
    },
    reasoning: `Soften ${trackName}`,
  };

  const explanation = response.explanation?.trim().length
    ? response.explanation
    : `Making ${trackName} softer.`;

  return {
    ...response,
    actions: [action],
    affectedTracks: [trackName],
    changes: [`Soften ${trackName}`],
    explanation,
  };
}

export function meanNoteVelocity(track: Track | undefined): number {
  if (!track) {
    return 0;
  }
  const notes = getTrackClips(track).flatMap((clip) => clip.notes);
  if (notes.length === 0) {
    return 0;
  }
  return notes.reduce((sum, note) => sum + note.velocity, 0) / notes.length;
}

function dropCurrentUserTurn(messages: ChatMessage[], currentPrompt: string): ChatMessage[] {
  const last = messages[messages.length - 1];
  if (last?.role === 'user' && last.content === currentPrompt) {
    return messages.slice(0, -1);
  }
  return messages;
}

function truncateContent(content: string): string {
  const trimmed = content.replace(/\s+/g, ' ').trim();
  if (trimmed.length <= CONTENT_TRUNCATE) {
    return trimmed;
  }
  return `${trimmed.slice(0, CONTENT_TRUNCATE - 1)}…`;
}

function uniqueNames(names: string[]): string[] {
  return [...new Set(names.map((name) => name.trim()).filter((name) => name.length > 0))];
}

function formatFollowUpScope(scope: ChatMessage['editScope']): string {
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

function matchProjectTrack(project: MusicProject, name: string): Track | undefined {
  const needle = name.trim().toLowerCase();
  return project.tracks.find((track) => (
    track.name.toLowerCase() === needle || track.type.toLowerCase() === needle
  ));
}

function isStringsLikeTrack(track: Track): boolean {
  return track.type === 'strings' || /\bstrings?\b/i.test(track.name);
}

function newestLayer(tracks: Track[]): Track {
  const numbered = [...tracks].sort((left, right) => layerIndex(right.name) - layerIndex(left.name));
  return numbered[0] ?? tracks[tracks.length - 1]!;
}

function layerIndex(name: string): number {
  const match = name.match(/(\d+)\s*$/);
  return match ? Number(match[1]) : 1;
}
