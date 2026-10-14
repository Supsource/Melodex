import { create } from 'zustand';
import { resolveTrackReferenceFromParameters } from '../../musicEngine/trackReference';

import { applyTrackInstrumentSelection, defaultInstrumentForTrackType } from '@common/audio';
import { PLAN_CATALOG, canCreateAnotherTrack, capProjectTracks, trackCapFor } from '@common/planCatalog';
import { defaultTrackDisplayName } from '@common/trackDisplay';
import { syncClipFields } from '@common/clips';
import { hasPlayableContent } from '@common/playback';
import { getPrimaryClipsUnmerged, normalizeClip } from '@common/project';
import { TRACK_COLORS } from '@common/trackColors';
import { cleanupProjectTracks, getTrackClips, shouldDisplayTrack, syncProjectTracks } from '@common/tracks';
import type {
  AddTrackRequest,
  AIResponse,
  AppInfo,
  ArrangementSection,
  AudioPlaybackState,
  AuthPublicSession,
  AuthUser,
  EntitlementSnapshot,
  ChatMessage,
  CopilotApiMessage,
  CopilotToolCard,
  GenerationStage,
  JsonValue,
  MenuAction,
  MidiClip,
  MidiNoteEvent,
  MidiCopilotSettings,
  MissingAssetRef,
  MusicAction,
  MusicProject,
  Track,
  TrackType,
  AiProviderStatus
} from '@common/types';
import { desktopCloudLlmEnabled } from '@common/desktopRelease';
import {
  addMusicalAttachment as mergeMusicalAttachment,
  CLIP_NO_LONGER_AVAILABLE,
  explicitClipsFromResolved,
  formatAttachedObjectsBlock,
  promptAttachmentIdentity,
  pruneStaleMusicalAttachments,
  type MusicalPromptAttachment
} from '@common/musicalContext';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { UsageLedger, operationForTool } from '@/lib/usageLedger';
import { watchMidiGenProgress } from '@/lib/midiGenProgress';
import { DEFAULT_GENERATION_MODE, type GenerationMode } from '@common/generationMode';
import { resolveMusicalAttachments } from '@/lib/resolveMusicalAttachments';
import { useToastStore } from '@/hooks/useToastStore';
import { audioEngine } from '@/services/audioEngine';
import { requestMidiAccess, setMidiInputDevice } from '@/services/midiInput';
import {
  applyPreferencesPatch,
  decideAutosaveRestore,
  mergeUserPreferences,
  type UserPreferences
} from '@common/userPreferences';
import {
  assistantFailureContent,
  changedTrackNames,
  cloneProjectSnapshot,
  restoreProjectFromSnapshot,
} from '../../services/chatSession';
import { createProject } from '../../services/aiPlan';
import { describeProtection, type Protection } from '../../services/protections';
import { compactConversation } from '@common/conversationCompaction';
import { computeVerifiedDiff } from '../../services/verifiedDiff';
import { projectHistory, snapshotCommand, type ProjectHistoryEntry } from '../../services/projectHistory';
import {
  computeAiOperationRecord,
  formatRecentOperationForPrompt,
  type LastAiOperation
} from '../../services/aiOperationRecord';
import { useAudioImportStore } from '@/features/audioImport/useAudioImport';
import { generateWaveformData } from '@/lib/utils';
import { projectThumbnailToUint8Array } from '@/lib/projectThumbnail';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { executeDawTool, toolResultsForInvocations } from '@/services/dawToolExecutor';
import type { DawToolContext } from '@/services/dawToolExecutor';
import { emptyScratchpad, type AgentScratchpad } from '../../common/agentScratchpad';
import { safeParseMusicalEditProposal } from '../../music-ops/schema';
import { fingerprintProject } from '../../music-ops/fingerprint';
import type { MusicalEditProposal } from '../../music-ops/types';
import { stopProposalPreview } from '../services/proposalPlayback';
import { buildAiPitchFreezeMap } from '../components/timeline/clipPreviewNotes';

const FALLBACK_ATTACHED_CLIP_PROPOSAL: MusicalEditProposal = {
  explanation: 'Apply the attached musical clip to the named track.',
  intent: 'replace clip',
  scope: {},
  constraints: [],
  changes: []
};

function proposalFromPlanResult(data: unknown): MusicalEditProposal {
  const parsed = safeParseMusicalEditProposal(data);
  if (parsed.success && parsed.data) {
    return parsed.data;
  }
  if (data && typeof data === 'object' && 'proposal' in data) {
    const nested = safeParseMusicalEditProposal((data as { proposal: unknown }).proposal);
    if (nested.success && nested.data) {
      return nested.data;
    }
  }
  return { ...FALLBACK_ATTACHED_CLIP_PROPOSAL };
}

function applyEntitlementTrackCap(previous: MusicProject | null, next: MusicProject): MusicProject {
  const entitlement = useAppStore.getState().entitlement;
  return capProjectTracks(previous, next, trackCapFor(entitlement?.planId, entitlement?.maxTracks));
}

function stripTrackMixerFields(track: Track): Omit<Track, 'volume' | 'pan' | 'muted' | 'solo' | 'color'> {
  const { volume: _v, pan: _p, muted: _m, solo: _s, color: _c, ...rest } = track;
  return rest;
}

function notesCoreEqual(left: MidiNoteEvent[] | undefined, right: MidiNoteEvent[] | undefined): boolean {
  const a = left ?? [];
  const b = right ?? [];
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.id !== y.id ||
      x.pitch !== y.pitch ||
      x.startTick !== y.startTick ||
      x.durationTicks !== y.durationTicks ||
      x.velocity !== y.velocity ||
      x.channel !== y.channel
    ) {
      return false;
    }
  }
  return true;
}

function projectsDifferForPersist(prev: MusicProject, next: MusicProject): boolean {
  if (
    prev.bpm !== next.bpm ||
    prev.key !== next.key ||
    prev.timeSignature !== next.timeSignature ||
    prev.tracks.length !== next.tracks.length ||
    (prev.patterns?.length ?? 0) !== (next.patterns?.length ?? 0)
  ) {
    return true;
  }
  for (let i = 0; i < prev.tracks.length; i += 1) {
    const a = prev.tracks[i]!;
    const b = next.tracks[i]!;
    if (
      a.id !== b.id ||
      a.volume !== b.volume ||
      a.pan !== b.pan ||
      a.muted !== b.muted ||
      a.solo !== b.solo ||
      a.instrumentId !== b.instrumentId ||
      a.type !== b.type
    ) {
      return true;
    }
    const aClips = a.midiData?.clips ?? [];
    const bClips = b.midiData?.clips ?? [];
    if (aClips.length !== bClips.length) {
      return true;
    }
    for (let c = 0; c < aClips.length; c += 1) {
      const ca = aClips[c]!;
      const cb = bClips[c]!;
      if (
        ca.id !== cb.id ||
        ca.startBar !== cb.startBar ||
        ca.lengthBars !== cb.lengthBars ||
        ca.patternRef !== cb.patternRef ||
        !notesCoreEqual(ca.notes, cb.notes)
      ) {
        return true;
      }
    }
  }
  const aPat = prev.patterns ?? [];
  const bPat = next.patterns ?? [];
  for (let i = 0; i < aPat.length; i += 1) {
    if (aPat[i]!.id !== bPat[i]!.id || !notesCoreEqual(aPat[i]!.notes, bPat[i]!.notes)) {
      return true;
    }
  }
  return false;
}

let keepVoicesTimer: ReturnType<typeof setTimeout> | null = null;
const KEEP_VOICES_DEBOUNCE_MS = 24;

function scheduleKeepVoicesReschedule(): void {
  if (keepVoicesTimer !== null) {
    clearTimeout(keepVoicesTimer);
  }
  keepVoicesTimer = setTimeout(() => {
    keepVoicesTimer = null;
    void audioEngine.rescheduleNotesKeepVoices();
  }, KEEP_VOICES_DEBOUNCE_MS);
}

function isMixerOnlyProjectChange(prev: MusicProject, next: MusicProject): boolean {
  if (prev.id !== next.id || prev.bpm !== next.bpm || prev.timeSignature !== next.timeSignature) {
    return false;
  }
  if (prev.tracks.length !== next.tracks.length) {
    return false;
  }
  for (let i = 0; i < prev.tracks.length; i += 1) {
    const a = prev.tracks[i]!;
    const b = next.tracks[i]!;
    if (a.id !== b.id) {
      return false;
    }
    if (JSON.stringify(stripTrackMixerFields(a)) !== JSON.stringify(stripTrackMixerFields(b))) {
      return false;
    }
  }
  return true;
}

function highlightProposedEdit(project: MusicProject, proposal: MusicalEditProposal, clipIds: string[]): void {
  const timeline = useTimelineStore.getState();
  timeline.beginAiHighlight();
  const scopedId = proposal.scope.sectionIds?.[0];
  const typeMatch = proposal.scope.sectionTypes?.[0];
  const sectionId = scopedId
    ?? project.arrangement.find((section) => section.type === typeMatch)?.id
    ?? null;
  timeline.setFocusedSection(sectionId);
  timeline.setAiAffectedClipIds(clipIds);
  timeline.setAiPitchFreezeByClipId(buildAiPitchFreezeMap(project, clipIds));
  focusFirstAffectedClip(project, clipIds);
}

function focusFirstAffectedClip(project: MusicProject, clipIds: string[]): void {
  const clipId = clipIds.find((id) => id.length > 0);
  if (!clipId) {
    return;
  }
  for (const track of project.tracks) {
    if (getTrackClips(track).some((clip) => clip.id === clipId)) {
      useTimelineStore.getState().openClipEditor(clipId, track.id);
      useTimelineStore.setState({ selectedTrackId: track.id });
      useAppStore.setState({ selectedClipIds: new Set([clipId]) });
      return;
    }
  }
}

interface SaveOptions {
  silent?: boolean;
}

interface UpdateProjectOptions {
  historyLabel?: string;
  skipHistory?: boolean;
  statusLine?: string;
  /** When true, do not overwrite the header status line (use toast for user feedback). */
  preserveStatusLine?: boolean;
  /** Rebuild MIDI schedule, keep SoundFont voices (piano-roll note edits). */
  keepVoicesReschedule?: boolean;
}

interface AppState {
  appInfo: AppInfo | null;
  audioState: AudioPlaybackState;
  canRedo: boolean;
  canUndo: boolean;
  currentProject: MusicProject | null;
  draft: string;
  generationMode: GenerationMode;
  musicalAttachments: MusicalPromptAttachment[];
  lastMusicalAttachments: MusicalPromptAttachment[];
  generationStage: GenerationStage;
  historyEntries: ProjectHistoryEntry[];
  historyLabel: string;
  isDirty: boolean;
  isExporting: boolean;
  isGenerating: boolean;
  isInitializing: boolean;
  isLoading: boolean;
  isSaving: boolean;
  lastAction: MenuAction | null;
  lastAIResponse: AIResponse | null;
  lastPrompt: string | null;
  /**
   * Compact memory of the last committed AI operation. Session-only; used to
   * resolve conversational references like "make it less repetitive". Cleared
   * on undo/redo so stale references never leak.
   */
  lastAiOperation: LastAiOperation | null;
  committingAiEdit: boolean;
  plannerStatus: AiProviderStatus;
  messages: ChatMessage[];
  statusLine: string;
  waveformCache: Record<string, number[]>;
  missingAssets: MissingAssetRef[] | null;
  versionHistoryOpen: boolean;
  exportDialogOpen: boolean;
  initializeApp: () => Promise<void>;
  runProjectAction: (action: MenuAction) => Promise<boolean>;
  adoptPersistedProject: (project: MusicProject, kind: 'new' | 'open') => Promise<void>;
  sendChatMessage: () => Promise<void>;
  sendMutationPrompt: (prompt: string) => Promise<void>;
  regenerateLastPrompt: () => Promise<void>;
  setDraft: (value: string) => void;
  setGenerationMode: (mode: GenerationMode) => void;
  addMusicalAttachment: (attachment: MusicalPromptAttachment) => void;
  removeMusicalAttachment: (index: number) => void;
  clearMusicalAttachments: () => void;
  setStatusLine: (value: string) => void;
  setCurrentProject: (project: MusicProject | null) => Promise<void>;
  updateProject: (updater: (project: MusicProject) => MusicProject, options?: UpdateProjectOptions) => Promise<boolean>;
  addTrack: (request?: TrackType | AddTrackRequest) => Promise<void>;
  removeTrack: (trackId: string) => Promise<void>;
  moveTrack: (trackId: string, direction: 'up' | 'down') => Promise<void>;
  updateTrack: (trackId: string, updater: (track: Track) => Track) => Promise<void>;
  setTrackInstrument: (trackId: string, instrumentId: NonNullable<Track['instrumentId']>) => Promise<void>;
  toggleTrackMute: (trackId: string) => Promise<void>;
  toggleTrackSolo: (trackId: string) => Promise<void>;
  markProjectDirty: () => void;
  clearDirty: () => void;
  saveCurrentProject: (options?: SaveOptions) => Promise<boolean>;
  togglePlayback: () => Promise<void>;
  /** Play/pause a single track–clip in the editor (hears that instrument in isolation). */
  toggleClipEditorPlayback: (project: MusicProject, track: Track, clip: MidiClip) => Promise<void>;
  stopPlayback: () => void;
  seekPlayback: (bar: number) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  setVersionHistoryOpen: (open: boolean) => void;
  setExportDialogOpen: (open: boolean) => void;
  dismissMissingAssets: () => void;
  subscribeToMenu: () => () => void;
  selectedClipIds: ReadonlySet<string>;
  selectOneClip: (clipId: string | null, trackId?: string | null) => void;
  toggleClipInSelection: (clipId: string) => void;
  clearClipSelection: () => void;
  selectAllClips: () => void;
  applyMarqueeClipSelection: (clipIds: string[], additive: boolean) => void;
  getWaveformForTrack: (trackId: string) => number[] | undefined;
  copilotStreamText: string | null;
  copilotAwaitingFirstToken: boolean;
  copilotToolsWorking: boolean;
  copilotActiveToolCards: CopilotToolCard[];
  midiCopilotSettings: MidiCopilotSettings;
  setMidiCopilotSettings: (partial: Partial<MidiCopilotSettings>) => Promise<void>;
  userPreferences: UserPreferences;
  patchUserPreferences: (partial: Partial<UserPreferences>) => Promise<void>;
  isMixerOpen: boolean;
  toggleMixer: () => void;
  armedTrackId: string | null;
  isRecording: boolean;
  pluginPanelTrackId: string | null;
  automationLaneTrackId: string | null;
  setArmedTrackId: (trackId: string | null) => void;
  setRecording: (value: boolean) => void;
  setPluginPanelTrackId: (trackId: string | null) => void;
  setAutomationLaneTrackId: (trackId: string | null) => void;
  user: AuthUser | null;
  isAuthenticated: boolean;
  entitlement: EntitlementSnapshot;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  setAuthState: (session: AuthPublicSession) => void;
}

const DEFAULT_TRACK_COLORS = TRACK_COLORS;

let copilotAnthropicMessages: CopilotApiMessage[] = [];
/** Scopes the agent asked the runtime to protect; session-level, cleared when the project changes. */
let agentProtections: Protection[] = [];

/**
 * Agent working memory for the CURRENT user turn. Reset at the start of
 * each turn; mutated only through the `agent_memory` tool. The agent loop
 * also stashes it on `enrichedProject.metadata.copilotScratchpad` each
 * round so the system-prompt builder can render it. See
 * src/common/agentScratchpad.ts.
 */
let agentScratchpad: AgentScratchpad = emptyScratchpad();

function resetCopilotConversation(): void {
  copilotAnthropicMessages = [];
  agentProtections = [];
  agentScratchpad = emptyScratchpad();
}

const INITIAL_MESSAGES: ChatMessage[] = [];

let hasAudioSubscription = false;
let hasAuthStateSubscription = false;
let hasEntitlementSubscription = false;
let hasExportProgressSubscription = false;
let hasHistorySubscription = false;
let hasAssetsMissingSubscription = false;
let autoSaveTimer: number | null = null;

function scheduleDebouncedAutosave(project: MusicProject): void {
  if (!hasElectronBridge() || !project.filePath) {
    return;
  }

  const delay = useAppStore.getState().userPreferences.autosaveDelayMs;
  if (delay === null) {
    return;
  }

  if (autoSaveTimer !== null) {
    window.clearTimeout(autoSaveTimer);
  }

  autoSaveTimer = window.setTimeout(() => {
    autoSaveTimer = null;
    const latest = useAppStore.getState().currentProject;

    if (!latest?.filePath) {
      return;
    }

    void getDesktopApi().project.autoSave(latest);
  }, delay);
}

async function pushProjectThumbnail(project: MusicProject): Promise<void> {
  if (!hasElectronBridge()) {
    return;
  }

  try {
    const bytes = await projectThumbnailToUint8Array(project);
    await getDesktopApi().project.saveThumbnail(project.id, bytes);
  } catch {
    /* optional */
  }
}

let lastAudioNotice: string | null = null;

function createMessage(
  role: ChatMessage['role'],
  content: string,
  extras?: Partial<
    Pick<ChatMessage, 'webSearchResults' | 'webSearchQuery' | 'webSearchError' | 'musicalAttachments'>
  >
): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString(),
    ...(extras ?? {})
  };
}

function uniqueStrings(values: Array<string | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
}

function uniqueNumbers(values: number[]): number[] {
  return [...new Set(values.filter((value) => Number.isInteger(value) && value > 0))].sort((left, right) => left - right);
}

function humanizeLabel(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function normalizeSectionName(value: unknown): ArrangementSection | undefined {
  const normalized = typeof value === 'string' ? value : undefined;
  return normalized && ['intro', 'verse', 'chorus', 'bridge', 'outro'].includes(normalized)
    ? normalized as ArrangementSection
    : undefined;
}

function barsForSection(project: MusicProject, section: ArrangementSection): number[] {
  return project.arrangement
    .filter((entry) => entry.type === section)
    .flatMap((entry) => Array.from({ length: entry.length }, (_, index) => entry.startBar + index));
}

function trackLabelFromAction(action: MusicAction): string | undefined {
  const parameters = action.parameters as Record<string, unknown>;
  const resolved = resolveTrackReferenceFromParameters(parameters);

  if (typeof parameters.trackName === 'string' && parameters.trackName.trim().length > 0) {
    return parameters.trackName.trim();
  }

  if (resolved.displayName) {
    return resolved.displayName;
  }

  if (resolved.trackType !== 'other') {
    return humanizeLabel(resolved.trackType);
  }

  return undefined;
}

function describeActionChange(action: MusicAction): string {
  const parameters = action.parameters as Record<string, unknown>;
  const section = normalizeSectionName(parameters.section);
  const trackLabel = trackLabelFromAction(action);
  const sectionLabel = section ? ` in the ${section}` : '';

  switch (action.type) {
    case 'create_song':
      return 'Built a fresh arrangement blueprint and generated new musical parts.';
    case 'add_instrument':
      return `Added ${trackLabel ?? 'a new layer'}${sectionLabel} to expand the arrangement.`;
    case 'add_section':
      return `Inserted a ${typeof parameters.sectionType === 'string' ? parameters.sectionType : 'new'} section to extend the structure.`;
    case 'duplicate_section':
      return `Repeated the ${typeof parameters.section === 'string' ? parameters.section : 'target'} section for more momentum.`;
    case 'extend_section':
      return `Extended the ${typeof parameters.section === 'string' ? parameters.section : 'target'} section for a longer payoff.`;
    case 'delete_section':
      return `Removed the ${typeof parameters.section === 'string' ? parameters.section : 'target'} section to tighten the arrangement.`;
    case 'modify_section':
      if (parameters.drop === true) {
        return `Built a drop${sectionLabel} to create more contrast before the groove returns.`;
      }
      return `Reshaped the section${sectionLabel}${trackLabel ? ` with ${trackLabel}` : ''} to better match the prompt.`;
    case 'adjust_track':
      return `Adjusted ${trackLabel ?? 'the part'}${sectionLabel} to refine the groove and tone.`;
    case 'change_tempo':
      return `Changed the tempo to ${typeof parameters.bpm === 'number' ? parameters.bpm : 'the requested'} BPM.`;
    case 'change_key':
      return `Moved the song into ${typeof parameters.key === 'string' ? parameters.key : 'the requested key'}.`;
    case 'generate_instrument':
      return `Generated an isolated ${trackLabel ?? 'instrument'} clip as audio and MIDI${sectionLabel}.`;
    default:
      return `Applied ${action.type}.`;
  }
}

function buildFallbackExplanation(actions: MusicAction[]): string {
  const lead = actions[0];

  if (!lead) {
    return 'I could not work out a concrete change to make.';
  }

  const summary = describeActionChange(lead).replace(/\.$/, '');
  return `I ${summary.charAt(0).toLowerCase()}${summary.slice(1)}.`;
}

function inferAffectedBarsFromActions(actions: MusicAction[], project: MusicProject): number[] {
  for (const action of actions) {
    if (action.type === 'create_song') {
      const totalBars = Math.max(project.durationBars ?? 0, project.arrangement.reduce(
        (max, section) => Math.max(max, section.startBar + section.length - 1),
        0
      ));
      return uniqueNumbers(Array.from({ length: totalBars }, (_, index) => index + 1));
    }
  }

  return uniqueNumbers(actions.flatMap((action) => {
    const parameters = action.parameters as Record<string, unknown>;
    const section = normalizeSectionName(parameters.section ?? parameters.sectionType);
    return section ? barsForSection(project, section) : [];
  }));
}

function inferAffectedTracksFromActions(actions: MusicAction[], project: MusicProject): string[] {
  return uniqueStrings(actions.flatMap((action) => {
    if (action.type === 'create_song') {
      return project.tracks.map((track) => track.name);
    }

    return [trackLabelFromAction(action)];
  }));
}

function finalizeAIResponse(
  response: AIResponse,
  project: MusicProject,
  rejectionNote = ''
): AIResponse {
  const debugSummary = project.metadata.aiDebugSummary as
    | {
      regeneratedTracks?: string[];
    }
    | undefined;
  const explanation = `${response.explanation?.trim() || buildFallbackExplanation(response.actions)}${rejectionNote}`;
  const baseChanges = uniqueStrings(
    response.changes.length > 0 ? response.changes : response.actions.map((action) => describeActionChange(action))
  );
  const changes =
    response.thinkingSummary && response.thinkingSummary.trim().length > 0
      ? uniqueStrings([`Plan recap: ${response.thinkingSummary}`, ...baseChanges])
      : baseChanges;
  const affectedTracks = uniqueStrings([
    ...response.affectedTracks,
    ...(Array.isArray(debugSummary?.regeneratedTracks) ? debugSummary.regeneratedTracks : []),
    ...inferAffectedTracksFromActions(response.actions, project)
  ]);
  const affectedBars = uniqueNumbers(
    response.affectedBars.length > 0 ? response.affectedBars : inferAffectedBarsFromActions(response.actions, project)
  );

  return {
    ...response,
    explanation,
    changes: changes.length > 0 ? changes : [buildFallbackExplanation(response.actions)],
    affectedTracks,
    affectedBars
  };
}

function createAssistantMessage(response: AIResponse): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role: 'assistant',
    content: response.explanation,
    createdAt: new Date().toISOString(),
    actions: response.actions,
    affectedBars: response.affectedBars,
    affectedTracks: response.affectedTracks,
    changes: response.changes,
    explanation: response.explanation,
    ...(response.thinkingSummary ? { thinkingSummary: response.thinkingSummary } : {})
  };
}

function pushAssistantMessage(response: AIResponse, projectDiffSummary?: string[]): void {
  console.log('[ChatSystem] assistant message added');
  console.log(`[ChatSystem] actions: ${response.actions.length}`);
  console.log(`[ChatSystem] tracks: ${response.affectedTracks.join(', ') || 'none'}`);

  useAppStore.setState((state) => ({
    messages: [
      ...state.messages,
      {
        ...createAssistantMessage(response),
        ...(projectDiffSummary && projectDiffSummary.length > 0 ? { projectDiffSummary } : {})
      }
    ]
  }));
}

function createTrack(request: TrackType | AddTrackRequest = 'other'): Track {
  const config: AddTrackRequest = typeof request === 'string' ? { type: request } : request;
  const type = config.type ?? 'other';

  return applyTrackInstrumentSelection(
    {
      id: crypto.randomUUID(),
      name: config.name?.trim() || defaultTrackDisplayName(type),
      type,
      clips: [],
      instrumentId: config.instrumentId ?? defaultInstrumentForTrackType(type),
      color: DEFAULT_TRACK_COLORS[type],
      volume: type === 'drums' ? -3 : type === 'bass' ? -4 : type === 'fx' || type === 'ambient' ? -10 : -6,
      pan: 0,
      muted: false,
      solo: false,
      userCreated: true,
      midiData: {
        clips: [],
        template: type === 'drums' || type === 'percussion' || type === 'lead' ? 'hiphop' : type === 'strings' || type === 'ambient' ? 'cinematic' : 'lofi',
        noteDensity: 0.58,
        intensity: 0.72,
        registerHint: 'mid',
        mood: 'chill'
      }
    },
    config.instrumentId ?? defaultInstrumentForTrackType(type)
  );
}



function normalizeProjectClips(project: MusicProject | null): MusicProject | null {
  if (!project) {
    return null;
  }

  const normalizedTracks = project.tracks.map((track) => {
    const sourceClips = getPrimaryClipsUnmerged(track);

    const normalizedClips = sourceClips.map((clip) =>
      normalizeClip(syncClipFields({
        ...clip,
        trackId: clip.trackId || track.id,
        startBar: typeof clip.startBar === 'number' ? clip.startBar : (clip.barStart ?? 1),
        length: typeof clip.length === 'number' ? clip.length : (clip.lengthBars ?? clip.barLength ?? 1)
      }), track, project)
    );

    const updatedTrack: Track = {
      ...track,
      clips: normalizedClips,
      midiData: track.midiData
        ? {
            ...track.midiData,
            clips: normalizedClips
          }
        : {
            clips: normalizedClips,
            template: 'lofi',
            noteDensity: 0.58,
            intensity: 0.72,
            registerHint: 'mid'
          }
    };

    return updatedTrack;
  });

  return cleanupProjectTracks(syncProjectTracks({
    ...project,
    tracks: normalizedTracks
  }));
}

function toHistoryEntries(): ProjectHistoryEntry[] {
  const historyState = projectHistory.getState();

  return [
    ...historyState.past,
    ...(historyState.current ? [historyState.current] : []),
    ...historyState.future
  ].reverse();
}

function createHistoryLabelFromPrompt(prompt: string): string {
  const normalized = prompt.trim().replace(/\s+/g, ' ');

  if (normalized.length === 0) {
    return 'AI composition update';
  }

  return normalized.length > 52
    ? `AI: ${normalized.slice(0, 49).trimEnd()}...`
    : `AI: ${normalized}`;
}

/**
 * Record a compact memory of the just-committed AI operation. Must be called
 * only AFTER `setCurrentProject(after)` and `projectHistory.execute(...)`
 * have succeeded, so failure paths never leave stale references behind.
 */
function recordCommittedAiOperation(input: {
  before: MusicProject;
  after: MusicProject;
  prompt: string;
  actions: MusicAction[];
}): void {
  const record = computeAiOperationRecord({
    before: input.before,
    after: input.after,
    prompt: input.prompt,
    actionTypes: input.actions.map((action) => action.type)
  });
  useAppStore.setState({ lastAiOperation: record });
}

async function reloadAudio(project: MusicProject | null): Promise<void> {
  if (!project) {
    audioEngine.dispose();
    return;
  }

  console.log('Reloading audio engine with new MIDI data', {
    projectId: project.id,
    updatedAt: project.updatedAt,
    midiGenerationTimestamp: project.metadata.midiGenerationTimestamp
  });
  console.log('[AppStore] Reloading audio with project', {
    projectId: project.id,
    updatedAt: project.updatedAt,
    tracks: project.tracks.map((track) => ({
      id: track.id,
      name: track.name,
      clips: track.midiData?.clips?.length ?? 0,
      notes: track.midiData?.clips?.reduce((total, clip) => total + clip.notes.length, 0) ?? 0
    }))
  });

  audioEngine.clear();
  await audioEngine.loadProject(project);
}

async function ensureProject(): Promise<MusicProject> {
  const currentProject = useAppStore.getState().currentProject;

  if (currentProject) {
    return currentProject;
  }

  console.log('[AppStore] ensureProject: no current project, creating new one');
  const newProjectResult = await getDesktopApi().project.newProject();
  console.log('[AppStore] ensureProject: new project created:', { success: newProjectResult.success, id: newProjectResult.data?.id, tracks: newProjectResult.data?.tracks?.length ?? 0 });

  if (!newProjectResult.success || newProjectResult.data === null) {
    throw new Error(newProjectResult.message);
  }

  return newProjectResult.data;
}

// The concrete model comes back from AIRouter on each round; before the
// first round result arrives we just render a neutral label.
const AGENT_INITIAL_MODEL_LABEL = '';

function formatCopilotToolLabel(
  tool: { name: string; input: Record<string, unknown> },
  project: MusicProject | null
): string {
  const trName = (id: string) => project?.tracks.find((t) => t.id === id)?.name ?? 'track';
  switch (tool.name) {
    case 'generate_midi':
      return `${tool.name}: ${Number(tool.input.bars ?? 0)} bars with Text2MIDI`;
    case 'place_generated_midi':
      return `${tool.name}: ${Array.isArray(tool.input.placements) ? tool.input.placements.length : 0} part(s)`;
    case 'createTrack':
      return `${tool.name}: "${String(tool.input.name ?? '')}" (${String(tool.input.type ?? '')})`;
    case 'setTempo':
      return `${tool.name}: ${String(tool.input.bpm ?? '')} BPM`;
    case 'setKey':
      return `${tool.name}: ${String(tool.input.key ?? '')} ${String(tool.input.scale ?? '')}`;
    case 'muteTrack':
      return `${tool.name}: "${trName(String(tool.input.trackId ?? ''))}"`;
    case 'applyEffect':
      return `${tool.name}: ${String(tool.input.effect ?? '')} on "${trName(String(tool.input.trackId ?? ''))}"`;
    case 'mix.analyze':
      return 'Analyzing mix';
    case 'mix.apply':
      return `Mix Brain (${String(tool.input.intent ?? 'default')})`;
    case 'mix.matchReference':
      return `Match reference (${String(tool.input.genre ?? 'current genre')})`;
    case 'neural.enhanceDrums':
      return 'Neural drum stems';
    case 'neural.enhance':
      return `Neural enhance (${String(tool.input.genre ?? 'current genre')})`;
    case 'duplicateSection':
      return `${tool.name}: bars ${String(tool.input.startBar ?? '')}–${String(tool.input.endBar ?? '')} → ${String(tool.input.toBar ?? '')}`;
    case 'exportStems':
      return `${tool.name} (${String(tool.input.format ?? 'wav')})`;
    case 'searchWeb': {
      const q = String(tool.input.query ?? '');
      return `${tool.name}: "${q.length > 48 ? `${q.slice(0, 48)}…` : q}"`;
    }
    case 'searchLibraryMidi':
      return `search MIDI library: "${String(tool.input.query ?? '')}"`;
    case 'insertLibraryMidi':
      return `insert MIDI clip on "${tool.input.trackId ? trName(String(tool.input.trackId)) : String(tool.input.trackQuery ?? 'track')}"`;
    case 'searchLibraryInstruments':
      return `search instruments: "${String(tool.input.query ?? '')}"`;
    case 'setTrackInstrument':
      return `set instrument on "${trName(String(tool.input.trackId ?? ''))}"`;
    case 'explainSelection':
      return tool.name;
    default: {
      // Activity text is derived only from the tool that is actually running and its real arguments.
      const ref = String(tool.input.trackQuery ?? '') || (tool.input.trackId ? trName(String(tool.input.trackId)) : '');
      const bars =
        tool.input.startBar !== undefined && tool.input.endBar !== undefined
          ? ` bars ${String(tool.input.startBar)}–${String(tool.input.endBar)}`
          : '';
      const target = [ref && `"${ref}"`, bars.trim()].filter(Boolean).join(' ');
      const verb: Record<string, string> = {
        inspect_project: 'Inspecting project',
        inspect_track: 'Inspecting',
        inspect_section: 'Inspecting section',
        inspect_selection: 'Inspecting selection',
        inspect_recent_change: 'Reviewing last change',
        inspect_midi: 'Reading notes of',
        inspect_library_midi: 'Reading library clip',
        inspect_working_diff: 'Checking changes so far',
        analyze_track_repetition: 'Analyzing repetition of',
        analyze_note_density: 'Analyzing density of',
        analyze_rhythm: 'Analyzing rhythm of',
        analyze_harmony: 'Analyzing harmony',
        analyze_pitch_motion: 'Analyzing pitch motion of',
        analyze_range_velocity: 'Analyzing range and velocity of',
        analyze_section_energy: 'Comparing section energy',
        compare_sections: 'Comparing sections',
        compare_tracks: 'Comparing tracks',
        transform_midi: 'Transforming notes of',
        revert_working_changes: 'Discarding working changes',
        revert_previous_operation: 'Reverting previous operation',
        protect_scope: 'Protecting scope',
        clear_protection: 'Clearing protection',
        write_midi: 'Writing MIDI to',
        generate_midi: 'Generating MIDI with Text2MIDI',
        place_generated_midi: 'Placing generated MIDI',
        undo_last_agent_op: 'Undoing last operation',
        redo_last_operation: 'Redoing operation',
        play_section: 'Playing section',
        start_transport: 'Starting playback',
        stop_transport: 'Stopping playback',
        replaceClipNotes: 'Rewriting notes of',
        editClipNotes: 'Editing notes of',
      };
      const v = verb[tool.name];
      return v ? `${v}${target ? ` ${target}` : ''}` : tool.name;
    }
  }
}

function buildDawToolContext(): DawToolContext {
  return {
    getProject: () => useAppStore.getState().currentProject,
    getStatusLine: () => useAppStore.getState().statusLine ?? '',
    getTurnBaseline: () => agentTurnBaseline,
    focusTimeline: (startBar, endBar) => useTimelineStore.getState().requestTimelineFocus(startBar, endBar),
    getProtections: () => agentProtections,
    setProtections: (next) => {
      agentProtections = next;
    },
    getScratchpad: () => agentScratchpad,
    setScratchpad: (next) => {
      agentScratchpad = next;
    },
    getLastCommittedEntry: () => projectHistory.peekLastCommitted(),
    updateProject: (updater, options) => useAppStore.getState().updateProject(updater, options),
    addTrack: (request) => useAppStore.getState().addTrack(request),
    exportStems: async (format) => {
      const project = useAppStore.getState().currentProject;
      if (!project) return 'No project loaded.';
      const stemFmt: 'wav24' | 'mp3' | 'flac' =
        format === 'mp3' ? 'mp3' : format === 'flac' ? 'flac' : 'wav24';
      const masterFmt: 'wav' | 'mp3' | 'flac' =
        format === 'mp3' ? 'mp3' : format === 'flac' ? 'flac' : 'wav';

      const result = await getDesktopApi().project.exportProject(project, {
        stems: true,
        master: true,
        stemFormat: stemFmt,
        masterFormat: masterFmt
      });
      return result.success ? `${result.message}` : result.error ?? 'Export failed';
    },
    getSelectedClipIds: () => useAppStore.getState().selectedClipIds,
    // Phase 2/3: expose UI selection, playback position, recent-op memory, and
    // an undo callback so the new inspect_/analyze_/undo_ tools work.
    getSelectedTrackId: () => useTimelineStore.getState().selectedTrackId,
    getFocusedSectionId: () => useTimelineStore.getState().focusedSectionId,
    getPlayheadBar: () => (useAppStore.getState().audioState?.currentPlayhead ?? 0) + 1,
    getLastAiOperation: () => useAppStore.getState().lastAiOperation,
    redoLastOperation: async () => {
      const cur = () => fingerprintProject(useAppStore.getState().currentProject ?? ({ arrangement: [], tracks: [], bpm: 0, key: '', timeSignature: '4/4', durationBars: 0 } as unknown as MusicProject));
      const before = cur();
      await useAppStore.getState().redo();
      const changed = before !== cur();
      if (changed) noteHistoryNavigation(-1);
      return changed;
    },
    playSection: async (startBar, endBar) => {
      useTimelineStore.getState().setPlaybackLoop({ startBar, endBar });
      if (!useAppStore.getState().audioState.isPlaying) await useAppStore.getState().togglePlayback();
    },
    startTransport: async () => {
      if (!useAppStore.getState().audioState.isPlaying) await useAppStore.getState().togglePlayback();
    },
    stopTransport: async () => {
      useAppStore.getState().stopPlayback();
    },
    undoLastOperation: async () => {
      const before = fingerprintProject(useAppStore.getState().currentProject ?? { arrangement: [], tracks: [], bpm: 0, key: '', timeSignature: '4/4', durationBars: 0 } as unknown as MusicProject);
      await useAppStore.getState().undo();
      const after = fingerprintProject(useAppStore.getState().currentProject ?? { arrangement: [], tracks: [], bpm: 0, key: '', timeSignature: '4/4', durationBars: 0 } as unknown as MusicProject);
      if (before !== after) noteHistoryNavigation(1);
      return before !== after;
    }
  };
}

/**
 * Run the Melodex AIRouter agent for one user turn.
 *
 * The provider/model is chosen by AIRouter configuration (user preferences,
 * env, defaults). The name of this function is provider-neutral because
 * the transport is AIRouter — the currently-selected model happens to be
 * Anthropic Claude, but that is not a product-level assumption.
 *
 * Returns `true` when the agent produced a real, verified musical change
 * (or handled a valid conversational/clarification turn). Returns `false`
 * when the agent explicitly declined the turn or errored, so the caller
 * can surface an honest response — never a silent fallback.
 */
/**
 * While an agent turn is running, tool-driven project edits must NOT push their
 * own undo entries. The turn commits exactly one snapshot command at the end,
 * so one user request == one undo step. Uses the existing projectHistory.
 */
let agentTransactionActive = false;
/** Set when the agent used undo/redo this turn: the project already matches a history state. */
let agentPostNavigationFingerprint: string | null = null;
/** The project right after the agent's last undo/redo this turn (edits after it are committed relative to it). */
let agentPostNavigationProject: MusicProject | null = null;
/** Undo steps minus redo steps the agent took this turn (to restore the history cursor if it then edits). */
let agentHistoryNetUndos = 0;
/** The committed project as it was when the current agent turn began. */
let agentTurnBaseline: MusicProject | null = null;

function noteHistoryNavigation(delta: 1 | -1): void {
  agentHistoryNetUndos += delta;
  const cur = useAppStore.getState().currentProject;
  agentPostNavigationFingerprint = cur ? fingerprintProject(cur) : null;
  agentPostNavigationProject = cur ? (structuredClone(cur) as MusicProject) : null;
}

async function runAirouterAgent(
  displayPrompt: string,
  snapshot: MusicProject,
  nextMessages: ChatMessage[],
  copilotFirstUserTurn: string,
  ledger: UsageLedger
): Promise<boolean> {
  const release = useAppStore.getState().appInfo;
  if (!desktopCloudLlmEnabled(release)) {
    return false;
  }
  const api = getDesktopApi();
  if (!hasElectronBridge() || typeof api.ai.copilotRound !== 'function') {
    return false;
  }

  // Older turns keep the dialogue but not their raw tool payloads (see compactConversation).
  copilotAnthropicMessages = compactConversation(copilotAnthropicMessages);
  const userIdx = copilotAnthropicMessages.length;
  copilotAnthropicMessages.push({ role: 'user', content: copilotFirstUserTurn });
  agentTransactionActive = true;
  agentPostNavigationFingerprint = null;
  agentPostNavigationProject = null;
  agentHistoryNetUndos = 0;
  agentTurnBaseline = snapshot;
  // Scratchpad is per-turn. A fresh goal/plan belongs to each user request;
  // carrying one over would confuse the agent on the next turn.
  agentScratchpad = emptyScratchpad();

  let streamUnsub: (() => void) | undefined;
  let fullExplanation = '';
  try {
    let roundStreamBuf = '';

    streamUnsub = api.ai.onCopilotStream((ev) => {
      if (ev.type === 'text_delta') {
        roundStreamBuf += ev.text;
        const merged = [fullExplanation, roundStreamBuf].filter(Boolean).join('\n\n').trim();
        useAppStore.setState({
          copilotStreamText: merged || null,
          copilotAwaitingFirstToken: false
        });
      }
    });

    let lastModel = AGENT_INITIAL_MODEL_LABEL;
    const allToolCards: CopilotToolCard[] = [];
    const maxRounds = 30;
    let exhaustedRounds = false;
    const usageTotals = { rounds: 0, prompt: 0, cached: 0, completion: 0, costUsd: 0, costReported: false };

    for (let round = 0; round < maxRounds; round += 1) {
      const projectNow = useAppStore.getState().currentProject ?? snapshot;
      const playhead = useAppStore.getState().audioState?.currentPlayhead ?? 0;
      const selected = useAppStore.getState().selectedClipIds;
      const timelineState = useTimelineStore.getState();
      const storeState = useAppStore.getState();

      // Phase 3: dynamic per-round context. Recent user messages, last
      // committed AI operation, focused section, selected track — all
      // packed into project.metadata so the compact snapshot builder in the
      // main process surfaces them to the model. No new IPC; no new
      // transport; nothing invented.
      const recentUserMessages = storeState.messages
        .filter((message) => message.role === 'user')
        .slice(-6)
        .map((message) => (message.content ?? '').trim())
        .filter((text) => text.length > 0);
      const recentOperationLine = storeState.lastAiOperation
        ? formatRecentOperationForPrompt(storeState.lastAiOperation)
        : '';

      const enrichedProject: MusicProject = {
        ...projectNow,
        metadata: {
          ...projectNow.metadata,
          copilotPlayheadBar: playhead + 1,
          copilotSelectedClipIds: [...selected] as unknown as JsonValue,
          copilotSelectedTrackId: timelineState.selectedTrackId ?? '',
          copilotFocusedSectionId: timelineState.focusedSectionId ?? '',
          copilotRecentUserMessages: recentUserMessages as unknown as JsonValue,
          copilotProtections: agentProtections.map(describeProtection) as unknown as JsonValue,
          copilotRecentOperation: recentOperationLine,
          copilotScratchpad: agentScratchpad as unknown as JsonValue
        },
      };

      roundStreamBuf = '';
      useAppStore.setState({
        generationStage: 'interpreting',
        copilotToolsWorking: true,
        copilotAwaitingFirstToken: true,
        copilotStreamText: fullExplanation || null,
        statusLine: round === 0 ? 'Copilot is thinking…' : 'Copilot is continuing…'
      });

      const roundResult = await api.ai.copilotRound(enrichedProject, copilotAnthropicMessages);

      if (!roundResult.success || !roundResult.data) {
        // Surface the real reason; the catch below rolls the working project back.
        throw new Error(roundResult.message || 'The AI request failed.');
      }

      const { stopReason, assistantText, toolUses, model, usage } = roundResult.data;
      if (usage) {
        usageTotals.rounds += 1;
        usageTotals.prompt += usage.promptTokens;
        usageTotals.cached += usage.cachedTokens ?? 0;
        usageTotals.completion += usage.completionTokens;
        if (typeof usage.costUsd === 'number') {
          usageTotals.costUsd += usage.costUsd;
          usageTotals.costReported = true;
        }
        console.log(
          `[AI Agent] round ${round + 1}: tools=[${toolUses.map((t) => t.name).join(', ') || 'none'}] in=${usage.promptTokens} cached=${usage.cachedTokens ?? 0} out=${usage.completionTokens}`
        );
      }
      if (typeof model === 'string' && model.length > 0) {
        lastModel = model;
      }

      // assistantText is the authoritative final text; the stream buffer is the same words. Never concatenate both.
      const mergedAssistant = (assistantText?.trim() ? assistantText : roundStreamBuf).trim();
      fullExplanation = [fullExplanation, mergedAssistant].filter(Boolean).join('\n\n').trim();

      useAppStore.setState({
        copilotStreamText: fullExplanation || null,
        copilotAwaitingFirstToken: false,
        copilotActiveToolCards: [...allToolCards]
      });

      // Only push the assistant turn to the running conversation if it
      // carried real content (text and/or tool_calls). A `{content: null,
      // tool_calls: undefined}` message pollutes the next round's history
      // and Anthropic responds to malformed history by producing empty
      // text — which is exactly the "hi → silent → fallback message" bug
      // we're eliminating.
      const assistantMsg = roundResult.data.content;
      const assistantHasText =
        assistantMsg.role === 'assistant' &&
        typeof assistantMsg.content === 'string' &&
        assistantMsg.content.trim().length > 0;
      const assistantHasToolCalls =
        assistantMsg.role === 'assistant' &&
        Array.isArray(assistantMsg.tool_calls) &&
        assistantMsg.tool_calls.length > 0;
      if (assistantHasText || assistantHasToolCalls) {
        copilotAnthropicMessages.push(assistantMsg);
      }

      if (stopReason === 'tool_use' && toolUses.length > 0) {
        const ctx = buildDawToolContext();

        for (const tu of toolUses) {
          allToolCards.push({
            id: tu.id,
            toolName: tu.name,
            label: formatCopilotToolLabel(tu, useAppStore.getState().currentProject ?? projectNow),
            status: 'running'
          });
        }
        useAppStore.setState({ copilotActiveToolCards: [...allToolCards], copilotToolsWorking: true });

        const strings: string[] = [];
        for (const tu of toolUses) {
          let stopProgress: (() => void) | undefined;
          const originalLabel = allToolCards.find((c) => c.id === tu.id)?.label;
          try {
            const running = allToolCards.find((c) => c.id === tu.id);
            if (running) useAppStore.setState({ statusLine: `${running.label}…` });
            if (running && tu.name === 'generate_midi') {
              stopProgress = watchMidiGenProgress((label) => {
                running.label = label;
                useAppStore.setState({ statusLine: label, copilotActiveToolCards: [...allToolCards] });
              });
            }
            const usageOp = operationForTool(tu.name);
            if (usageOp) await ledger.ensure(usageOp, tu.name);
            strings.push(await executeDawTool(tu.name, tu.input, ctx));
            const card = allToolCards.find((c) => c.id === tu.id);
            if (card) {
              card.status = 'done';
              if (originalLabel !== undefined) card.label = originalLabel;
            }
          } catch (err) {
            strings.push(err instanceof Error ? err.message : 'Tool error');
            const card = allToolCards.find((c) => c.id === tu.id);
            if (card) {
              card.status = 'error';
              if (tu.name === 'generate_midi') card.label = 'MIDI generation failed';
            }
          } finally {
            stopProgress?.();
          }
          useAppStore.setState({ copilotActiveToolCards: [...allToolCards] });
        }

        copilotAnthropicMessages.push(...toolResultsForInvocations(toolUses, strings));
        if (round === maxRounds - 1) exhaustedRounds = true;
        continue;
      }

      break;
    }

    // -------------------------------------------------------------------
    // OUTCOME CONTRACT
    //
    // Every agent turn ends in EXACTLY ONE of three outcomes. There is no
    // fingerprint gate that overrides the model's own words, and there is
    // no "trivial confirmation" filter that rewrites short replies.
    //
    //   1. CONVERSE — model returned text and called zero tools.
    //      Whatever it said IS the response. No commit, no history,
    //      no verification. This is how the agent chats, answers
    //      questions, and asks clarification.
    //
    //   2. COMMITTED — tools ran AND the project fingerprint changed.
    //      Commit atomically, record recent-op memory, surface tool
    //      cards + diff. This is the only path that mutates history.
    //
    //   3. DECLINED — tools ran but nothing musical changed. Prefer
    //      the model's own explanation; otherwise be honest. No
    //      commit, no history, no fake "Done.".
    // -------------------------------------------------------------------
    if (usageTotals.rounds > 0) {
      const uncached = usageTotals.prompt - usageTotals.cached;
      const cost = usageTotals.costReported
        ? usageTotals.costUsd
        : (uncached * 3 + usageTotals.cached * 0.3 + usageTotals.completion * 15) / 1_000_000;
      console.log(
        `[AI Agent] turn usage: rounds=${usageTotals.rounds} input=${usageTotals.prompt} cached=${usageTotals.cached} uncached=${uncached} output=${usageTotals.completion} ${usageTotals.costReported ? 'cost' : 'approxCost'}=$${cost.toFixed(4)}${usageTotals.cached === 0 ? ' (NO cache hits: prompt caching is not being applied)' : ''}`
      );
    }
    const projectAfter = useAppStore.getState().currentProject ?? snapshot;
    // The verified account comes from the real before/after projects, never from the model's text.
    const diffLines = computeVerifiedDiff(snapshot, projectAfter).lines;
    const changedTracks = changedTrackNames(snapshot, projectAfter);
    const executedToolCount = allToolCards.length;
    const anyToolCalled = executedToolCount > 0;
    const musicallyChanged = fingerprintProject(snapshot) !== fingerprintProject(projectAfter);
    const rawExplanation = [
      fullExplanation.trim(),
      exhaustedRounds ? `(I stopped after ${maxRounds} steps; the project reflects the work completed so far.)` : ''
    ].filter(Boolean).join('\n\n');

    console.log(
      `[AI Agent] outcome: toolsCalled=${anyToolCalled} musicallyChanged=${musicallyChanged} textLen=${rawExplanation.length} tracksBefore=${snapshot.tracks.length} tracksAfter=${projectAfter.tracks.length}`
    );

    // OUTCOME 1: CONVERSE.
    if (!anyToolCalled) {
      const text = rawExplanation.length > 0
        ? rawExplanation
        : "I heard you, but the model returned nothing. Try rephrasing?";
      useAppStore.setState({
        messages: [
          ...nextMessages,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: text,
            createdAt: new Date().toISOString(),
          }
        ],
        generationStage: 'ready',
        lastPrompt: displayPrompt,
        lastAIResponse: {
          actions: [],
          affectedBars: [],
          affectedTracks: [],
          changes: [],
          explanation: text,
          provider: 'anthropic',
          model: lastModel,
        },
        statusLine: 'Agent responded.',
      });
      return true;
    }

    // OUTCOME 2: COMMITTED.
    if (musicallyChanged) {
      await ledger.settle(true);
      // If the only effect was undo/redo on the real history stack, the stack
      // already describes this state; pushing another entry would corrupt it.
      const onlyHistoryNavigation =
        agentPostNavigationFingerprint !== null &&
        fingerprintProject(projectAfter) === agentPostNavigationFingerprint;
      if (!onlyHistoryNavigation) {
        // If the agent navigated history (undo/redo) and then kept editing, put the history
        // cursor back where this turn started, so the turn is exactly ONE step from the
        // state the user had, and undoing it restores that state precisely.
        while (agentHistoryNetUndos > 0) {
          projectHistory.redo(snapshot);
          agentHistoryNetUndos -= 1;
        }
        while (agentHistoryNetUndos < 0) {
          projectHistory.undo(snapshot);
          agentHistoryNetUndos += 1;
        }
        projectHistory.execute(
          snapshotCommand(createHistoryLabelFromPrompt(displayPrompt), snapshot, projectAfter),
          snapshot
        );
        recordCommittedAiOperation({
          before: snapshot,
          after: projectAfter,
          prompt: displayPrompt,
          actions: [],
        });
      } else {
        // Pure undo/redo is not a creative operation: nothing to remember as "what you just did".
        useAppStore.setState({ lastAiOperation: null });
      }

      const recap = rawExplanation.length > 0
        ? rawExplanation
        : diffLines.length > 0
          ? `Applied: ${diffLines.join(' ')}`
          : changedTracks.length > 0
            ? `Updated ${changedTracks.join(', ')}.`
            : `Ran ${executedToolCount} tool${executedToolCount === 1 ? '' : 's'} against the project.`;

      useAppStore.setState({
        messages: [
          ...nextMessages,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            content: recap,
            createdAt: new Date().toISOString(),
            affectedTracks: changedTracks,
            ...(allToolCards.length > 0 ? { copilotToolCards: [...allToolCards] } : {}),
            ...(diffLines.length > 0 ? { projectDiffSummary: diffLines } : {})
          }
        ],
        isDirty: true,
        generationStage: 'ready',
        lastPrompt: displayPrompt,
        lastAIResponse: {
          actions: [],
          affectedBars: [],
          affectedTracks: changedTracks,
          changes: [],
          explanation: recap,
          provider: 'anthropic',
          model: lastModel,
        },
        statusLine: 'Agent finished.',
      });
      return true;
    }

    // OUTCOME 3: DECLINED (tools ran, project unchanged).
    const honest = rawExplanation.length > 0
      ? rawExplanation
      : `I called ${executedToolCount} tool${executedToolCount === 1 ? '' : 's'} but nothing in the project changed. Want me to try a different approach?`;
    useAppStore.setState({
      messages: [
        ...nextMessages,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: honest,
          createdAt: new Date().toISOString(),
          ...(allToolCards.length > 0 ? { copilotToolCards: [...allToolCards] } : {}),
        }
      ],
      generationStage: 'ready',
      lastPrompt: displayPrompt,
      lastAIResponse: {
        actions: [],
        affectedBars: [],
        affectedTracks: [],
        changes: [],
        explanation: honest,
        provider: 'anthropic',
        model: lastModel,
        warnings: ['no_musical_change'],
      },
      statusLine: 'Tools ran; project unchanged.',
    });
    return true;
  } catch (error) {
    copilotAnthropicMessages.splice(userIdx);
    // Roll back: a thrown turn must never leave a half-built project behind.
    const current = useAppStore.getState().currentProject;
    if (current && fingerprintProject(current) !== fingerprintProject(snapshot)) {
      agentTransactionActive = false;
      await useAppStore.getState().setCurrentProject(restoreProjectFromSnapshot(snapshot));
    }
    throw error;
  } finally {
    agentTransactionActive = false;
    streamUnsub?.();
    useAppStore.setState({
      copilotStreamText: null,
      copilotAwaitingFirstToken: false,
      copilotToolsWorking: false,
      copilotActiveToolCards: []
    });
  }
}





async function executePrompt(
  prompt: string,
  attachmentOverride?: MusicalPromptAttachment[]
): Promise<void> {
  const api = getDesktopApi();
  const identities = attachmentOverride ?? useAppStore.getState().musicalAttachments;

  let augmentedPromptForLlm = prompt;
  let project = await ensureProject();
  if (!useAppStore.getState().currentProject) {
    await useAppStore.getState().setCurrentProject(project);
    projectHistory.reset();
  }
  const snapshotEarly = useAppStore.getState().currentProject;
  const { resolved, failed } = await resolveMusicalAttachments(identities, snapshotEarly);
  const timelineIdentities = identities.filter((item) => item.source === 'timeline');
  const timelineResolved = resolved.filter((item): item is Extract<typeof item, { source: 'timeline' }> => item.source === 'timeline');
  const libraryResolved = resolved.filter((item) => item.source === 'library');
  if (timelineIdentities.length > 0 && timelineResolved.length === 0) {
    useToastStore.getState().pushToast(CLIP_NO_LONGER_AVAILABLE);
    return;
  }
  if (failed.length > 0) {
    useToastStore.getState().pushToast(
      timelineIdentities.length > 0 ? CLIP_NO_LONGER_AVAILABLE : 'Could not resolve a musical attachment.'
    );
  }
  const attachedBlock = formatAttachedObjectsBlock(libraryResolved);
  if (attachedBlock) {
    augmentedPromptForLlm = `${augmentedPromptForLlm}\n\n${attachedBlock}`;
  }
  const storedIdentities = resolved.map((item) => promptAttachmentIdentity(item));
  const explicitClips = explicitClipsFromResolved(timelineResolved);

  const nextMessages = [
    ...useAppStore.getState().messages,
    createMessage('user', prompt, {
      ...(storedIdentities.length > 0 ? { musicalAttachments: storedIdentities } : {})
    })
  ];
  let snapshotForUndo: MusicProject | null = null;

  if (audioEngine.isPreviewingProposal()) {
    await stopProposalPreview();
  }
  useTimelineStore.getState().clearAiHighlight();

  useAppStore.setState({
    draft: '',
    musicalAttachments: [],
    lastMusicalAttachments: storedIdentities,
    messages: nextMessages,
    isGenerating: true,
    generationStage: 'interpreting',
    statusLine: 'Understanding your project...',
  });

  try {
    const snapshot = useAppStore.getState().currentProject;
    if (!snapshot) {
      throw new Error('No project state after ensureProject.');
    }
    snapshotForUndo = cloneProjectSnapshot(snapshot);

    // ONE PATH: user message -> AIRouter agent -> tools. Nothing inspects the
    // user's words before the agent does. Usage is metered from the tools that
    // actually run (see UsageLedger), never from the prompt.
    const userMessage = nextMessages[nextMessages.length - 1];
    const ledger = new UsageLedger(userMessage?.id ?? crypto.randomUUID());
    console.log(`[AI Agent] entering agent loop: tracks=${snapshot.tracks.length}`);
    useTimelineStore.getState().beginAiHighlight();
    let handled = false;
    try {
      handled = await runAirouterAgent(prompt, snapshot, nextMessages, augmentedPromptForLlm, ledger);
    } finally {
      useTimelineStore.getState().clearAiHighlight();
      await ledger.settle(false);
    }

    if (!handled) {
      // Only reached when the AIRouter transport itself is unavailable.
      projectHistory.discardLastUndoPointIfUnchanged();
      useAppStore.setState({
        generationStage: 'ready',
        messages: [
          ...nextMessages,
          createMessage(
            'assistant',
            "AIRouter isn't reachable from this session. Check your connection and sign-in, then try again."
          )
        ],
        statusLine: 'AIRouter unavailable.',
      });
    }
  } catch (error) {
    useTimelineStore.getState().clearAiHighlight();
    if (snapshotForUndo !== null) {
      await useAppStore.getState().setCurrentProject(restoreProjectFromSnapshot(snapshotForUndo));
      projectHistory.discardLastUndoPointIfUnchanged();
    }

    const errMsg = error instanceof Error ? error.message : 'Unknown error.';

    useAppStore.setState({
      generationStage: 'error',
      messages: [...nextMessages, createMessage('assistant', assistantFailureContent(errMsg))],
      statusLine: errMsg
    });
  } finally {
    useAppStore.setState({
      isGenerating: false,
      copilotStreamText: null,
      copilotAwaitingFirstToken: false,
      copilotToolsWorking: false,
      copilotActiveToolCards: []
    });
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  appInfo: null,
  audioState: {
    isReady: false,
    isPlaying: false,
    isInitializing: false,
    isLoadingVoices: false,
    engineMode: 'soundfont',
    currentPlayhead: 0,
    currentTimeSeconds: 0
  },
  canRedo: false,
  canUndo: false,
  currentProject: null,
  draft: '',
  generationMode: DEFAULT_GENERATION_MODE,
  musicalAttachments: [],
  lastMusicalAttachments: [],
  generationStage: 'idle',
  historyEntries: [],
  historyLabel: 'No history yet.',
  isDirty: false,
  isExporting: false,
  isGenerating: false,
  isInitializing: false,
  isLoading: false,
  isSaving: false,
  lastAction: null,
  lastAIResponse: null,
  lastPrompt: null,
  lastAiOperation: null,
  committingAiEdit: false,
  plannerStatus: { gemini: false, openai: false, anthropic: false },
  messages: INITIAL_MESSAGES,
  selectedClipIds: new Set<string>(),
  statusLine: 'Ready for the first prompt.',
  waveformCache: {},
  missingAssets: null,
  versionHistoryOpen: false,
  exportDialogOpen: false,
  copilotStreamText: null,
  copilotAwaitingFirstToken: false,
  copilotToolsWorking: false,
  copilotActiveToolCards: [],
  midiCopilotSettings: {
    enabled: true,
    aggressiveness: 'balanced'
  },
  userPreferences: mergeUserPreferences(undefined),
  isMixerOpen: false,
  toggleMixer: () => {
    set((s) => ({ isMixerOpen: !s.isMixerOpen }));
  },
  armedTrackId: null,
  isRecording: false,
  pluginPanelTrackId: null,
  automationLaneTrackId: null,
  setArmedTrackId: (trackId) => set({ armedTrackId: trackId }),
  setRecording: (value) => set({ isRecording: value }),
  setPluginPanelTrackId: (trackId) => {
    if (trackId && (get().appInfo?.packaged === true || get().appInfo?.plugins === false)) {
      set({
        pluginPanelTrackId: null,
        statusLine: 'VST/AU plugin hosting is not included in this desktop build.'
      });
      return;
    }
    set({ pluginPanelTrackId: trackId });
  },
  setAutomationLaneTrackId: (trackId) => set({ automationLaneTrackId: trackId }),
  user: null,
  isAuthenticated: false,
  entitlement: {
    planId: 'free',
    entitled: false,
    status: 'none',
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    generationLimit: PLAN_CATALOG.free.generationLimit,
    generationsRemaining: PLAN_CATALOG.free.generationLimit,
    generationsUsed: 0,
    midiGenerationLimit: PLAN_CATALOG.free.midiGenerationLimit,
    midiGenerationsRemaining: PLAN_CATALOG.free.midiGenerationLimit,
    midiGenerationsUsed: 0,
    editLimit: PLAN_CATALOG.free.editLimit,
    editsRemaining: PLAN_CATALOG.free.editLimit,
    editsUsed: 0,
    maxTracks: PLAN_CATALOG.free.maxTracks
  },
  async login() {
    if (!hasElectronBridge()) {
      return;
    }
    await getDesktopApi().auth.login();
  },
  async logout() {
    if (!hasElectronBridge()) {
      return;
    }
    await getDesktopApi().auth.logout();
    resetCopilotConversation();
    set({
      messages: [...INITIAL_MESSAGES],
      draft: '',
      lastPrompt: null,
      lastAIResponse: null,
      copilotStreamText: null,
      copilotAwaitingFirstToken: false,
      copilotToolsWorking: false,
      copilotActiveToolCards: [],
      statusLine: 'Signed out.'
    });
  },
  setAuthState(session) {
    set({
      isAuthenticated: session.isAuthenticated,
      user: session.user ?? null
    });
  },
  async setMidiCopilotSettings(partial) {
    if (hasElectronBridge()) {
      await getDesktopApi().features.setMidiCopilot(partial);
    }
    set((state) => ({
      midiCopilotSettings: {
        ...state.midiCopilotSettings,
        ...partial
      }
    }));
  },
  async patchUserPreferences(partial) {
    const next = applyPreferencesPatch(get().userPreferences, partial);
    set({ userPreferences: next });
    if (Object.prototype.hasOwnProperty.call(partial, 'midiInputDeviceId')) {
      setMidiInputDevice(next.midiInputDeviceId);
    }
    if (!hasElectronBridge()) {
      return;
    }
    try {
      const persisted = await getDesktopApi().preferences.patch(partial);
      set({ userPreferences: persisted });
      if (Object.prototype.hasOwnProperty.call(partial, 'midiInputDeviceId')) {
        setMidiInputDevice(persisted.midiInputDeviceId);
      }
    } catch {
      try {
        const fresh = mergeUserPreferences(await getDesktopApi().preferences.get());
        set({ userPreferences: fresh });
      } catch {
        /* keep optimistic cache */
      }
    }
  },
  async initializeApp() {
    set({ isInitializing: true });

    if (!hasAudioSubscription) {
      hasAudioSubscription = true;
      audioEngine.subscribe((audioState) => {
        const nextState: Partial<AppState> = { audioState };

        if (audioState.error && audioState.error !== lastAudioNotice) {
          lastAudioNotice = audioState.error;
          nextState.statusLine = audioState.error;
        } else if (!audioState.error && !audioState.isLoadingVoices && audioState.engineMode === 'synth') {
          const fallbackNotice = 'Failed to load soundfonts — falling back to synths.';

          if (lastAudioNotice !== fallbackNotice) {
            lastAudioNotice = fallbackNotice;
            nextState.statusLine = fallbackNotice;
          }
        } else if (audioState.engineMode === 'mixed') {
          const mixedNotice = 'Loaded partial soundfonts — blended with synth fallback.';

          if (lastAudioNotice !== mixedNotice) {
            lastAudioNotice = mixedNotice;
            nextState.statusLine = mixedNotice;
          }
        } else if (audioState.engineMode === 'soundfont') {
          lastAudioNotice = null;
        }

        set(nextState);
      });
    }

    if (!hasExportProgressSubscription) {
      hasExportProgressSubscription = true;
      getDesktopApi().project.onExportProgress((progress) => {
        set({
          statusLine: progress.message
        });
      });
    }

    if (!hasHistorySubscription) {
      hasHistorySubscription = true;
      projectHistory.subscribe((historyState) => {
        set({
          canRedo: historyState.canRedo,
          canUndo: historyState.canUndo,
          historyEntries: toHistoryEntries(),
          historyLabel: historyState.current?.label ?? 'No history yet.'
        });
      });
    }

    if (hasElectronBridge()) {
      if (!hasAssetsMissingSubscription) {
        hasAssetsMissingSubscription = true;
        getDesktopApi().project.onAssetsMissing((items) => {
          set({ missingAssets: items });
        });
      }
    }

    if (hasElectronBridge() && !hasAuthStateSubscription) {
      hasAuthStateSubscription = true;
      try {
        const session = await getDesktopApi().auth.getSession();
        set({
          isAuthenticated: session.isAuthenticated,
          user: session.user ?? null
        });
      } catch {
        set({ isAuthenticated: false, user: null });
      }
      getDesktopApi().auth.onAuthState((session) => {
        set({
          isAuthenticated: session.isAuthenticated,
          user: session.user ?? null
        });
        void getDesktopApi()
          .ai.getProviderStatus()
          .then((plannerStatus) => set({ plannerStatus }))
          .catch(() => undefined);
      });
    } else if (!hasElectronBridge()) {
      set({ isAuthenticated: true, user: null });
    }

    if (hasElectronBridge() && !hasEntitlementSubscription) {
      hasEntitlementSubscription = true;
      try {
        const entitlement = await getDesktopApi().entitlements.get();
        set({ entitlement });
      } catch {
        /* keep default */
      }
      getDesktopApi().entitlements.onChanged((entitlement) => {
        set({ entitlement });
      });
    }

    try {
      const info = await getDesktopApi().app.getInfo();
      set({
        appInfo: info,
        statusLine: hasElectronBridge()
          ? 'Electron bridge connected.'
          : 'Browser fallback mode.'
      });

      if (hasElectronBridge()) {
        try {
          const mc = await getDesktopApi().features.getMidiCopilot();
          set({ midiCopilotSettings: mc });
        } catch {
          /* keep defaults */
        }
        try {
          const prefs = mergeUserPreferences(await getDesktopApi().preferences.get());
          set({ userPreferences: prefs });
          try {
            const plannerStatus = await getDesktopApi().ai.getProviderStatus();
            set({ plannerStatus });
          } catch {
            /* keep defaults */
          }
          try {
            await requestMidiAccess();
            setMidiInputDevice(prefs.midiInputDeviceId);
          } catch {
            /* MIDI optional */
          }
        } catch {
          /* keep defaults */
        }
      }

      if (hasElectronBridge()) {
        const recovery = await getDesktopApi().project.checkAutosaveRecovery();

        if (recovery.success && recovery.data) {
          const candidate = recovery.data;
          const shouldRestore = decideAutosaveRestore(
            get().userPreferences.confirmAutosaveRestore,
            () =>
              window.confirm(
                `Restore from auto-save for "${candidate.projectName}"?\n\nA newer autosave recovery file was found next to your saved project.`
              )
          );

          if (shouldRestore) {
            const restored = await getDesktopApi().project.restoreAutosave(candidate.projectPath);

            if (restored.success && restored.data) {
              await get().setCurrentProject(restored.data);
              projectHistory.reset(restored.data, 'Restored from autosave');
              set({
                isDirty: true,
                statusLine: 'Project restored from autosave.'
              });
            }
          }
        }
      }
    } finally {
      set({ isInitializing: false });
    }
  },
  async adoptPersistedProject(project, kind) {
    resetCopilotConversation();
    await get().setCurrentProject(project);
    projectHistory.reset();
    set({
      isDirty: false,
      statusLine: kind === 'new' ? 'Ready.' : `Opened ${project.name}.`,
      messages: kind === 'new' ? [] : [...INITIAL_MESSAGES],
      draft: '',
      ...(kind === 'open'
        ? { lastPrompt: null, lastAIResponse: null }
        : {})
    });
  },
  async runProjectAction(action) {
    if (action === 'edit:undo') {
      await get().undo();
      return false;
    }

    if (action === 'edit:redo') {
      await get().redo();
      return false;
    }

    const api = getDesktopApi();
    const currentProject = get().currentProject;

    if (action === 'project:export') {
      if (!currentProject) {
        set({
          lastAction: action,
          statusLine: 'Create or open a project before exporting.'
        });
        return false;
      }

      if (!hasElectronBridge()) {
        set({
          lastAction: action,
          isExporting: true,
          statusLine: 'Browser preview only — exporting a ZIP placeholder.'
        });
        try {
          const result = await api.project.exportProject(currentProject);

          if (result.success) {
            set({
              statusLine: result.message
            });

            if (result.data !== null) {
              const files = result.data.files;
              set((state) => ({
                messages: [
                  ...state.messages,
                  createMessage(
                    'assistant',
                    `Export complete.\n\n${files.map((filePath) => `- ${filePath}`).join('\n')}`
                  )
                ]
              }));
            }
          } else {
            set({
              statusLine: result.message
            });
          }
        } catch (error) {
          set({
            statusLine: error instanceof Error ? error.message : 'Unexpected desktop bridge error.'
          });
        } finally {
          set({ isExporting: false });
        }
        return false;
      }

      set({
        lastAction: action,
        exportDialogOpen: true,
        statusLine: 'Configure audio export.'
      });
      return false;
    }

    set({
      lastAction: action,
      ...(action === 'project:open' ? { isLoading: true } : {}),
      ...(action === 'project:save' ? { isSaving: true } : {}),
      statusLine: `Running ${action.replace('project:', '').replace('-', ' ')}...`
    });

    try {
      if (action === 'audio:import') {
        if (get().appInfo?.audioRemix === false || get().appInfo?.packaged === true) {
          set({ statusLine: 'Audio remix analysis is not included in this desktop build.' });
          return false;
        }
        const importResult = await useAudioImportStore.getState().importAudio();

        if (importResult) {
          set({
            statusLine: `[${useAudioImportStore.getState().remixStage ?? 'analysis'}] Analyzing audio...`
          });
        } else {
          const error = useAudioImportStore.getState().importError;
          set({
            statusLine: error ?? 'Import cancelled.'
          });
        }

        return false;
      }

      const result = action === 'project:new'
        ? await api.project.newProject()
        : action === 'project:open'
          ? await api.project.openProject()
          : await api.project.saveProject(currentProject as MusicProject);

      if (result.success && result.data !== null) {
        if (action === 'project:new') {
          await get().adoptPersistedProject(result.data, 'new');
        } else if (action === 'project:open') {
          await get().adoptPersistedProject(result.data, 'open');
        } else {
          await get().setCurrentProject(result.data);
          set({
            isDirty: false,
            statusLine: result.message
          });
          projectHistory.replaceCurrent(
            result.data,
            projectHistory.getState().current?.label ?? `Saved ${result.data.name}`
          );
          void pushProjectThumbnail(result.data);
        }
        return true;
      }
      set({
        statusLine: result.message
      });
      return false;
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unexpected desktop bridge error.'
      });
      return false;
    } finally {
      set({
        isExporting: false,
        isLoading: false,
        isSaving: false
      });
    }
  },
  async sendChatMessage() {
    const draft = get().draft.trim();

    if (draft.length === 0) {
      return;
    }

    await executePrompt(draft);
  },
  async sendMutationPrompt(prompt) {
    if (get().isGenerating || !prompt.trim()) {
      return;
    }

    await executePrompt(prompt);
  },
  async regenerateLastPrompt() {
    const lastPrompt = get().lastPrompt;

    if (!lastPrompt || get().isGenerating) {
      return;
    }

    await executePrompt(lastPrompt, get().lastMusicalAttachments);
  },
  setDraft(value) {
    set({ draft: value });
  },
  setGenerationMode(mode) {
    set({ generationMode: mode });
  },
  addMusicalAttachment(attachment) {
    set((s) => ({
      musicalAttachments: mergeMusicalAttachment(s.musicalAttachments, attachment)
    }));
  },
  removeMusicalAttachment(index) {
    set((s) => ({
      musicalAttachments: s.musicalAttachments.filter((_, i) => i !== index)
    }));
  },
  clearMusicalAttachments() {
    set({ musicalAttachments: [] });
  },
  setStatusLine(value) {
    set({ statusLine: value });
  },
  async setCurrentProject(project) {
    const stack = new Error().stack;
    console.log(`[${Date.now()}] [AppStore] setCurrentProject START`, { projectId: project?.id, name: project?.name, tracks: project?.tracks?.length ?? 0 });
    console.log('[AppStore] Stack:', stack?.split('\n').slice(1, 5).join('\n'));
    
    const normalizedProject = normalizeProjectClips(project);
    console.log('[AppStore] Normalized project track count:', normalizedProject?.tracks?.length ?? 0);
    console.log('[ProjectState] Loaded tracks:');
    for (const track of (normalizedProject?.tracks ?? [])) {
      const clipCount = track.midiData?.clips?.length ?? 0;
      const topLevelClips = track.clips?.length ?? 0;
      const hasMidiData = !!track.midiData;
      const hasClips = (track.midiData?.clips?.length ?? 0) > 0 || (track.clips?.length ?? 0) > 0;
      const isUserCreated = track.userCreated ?? false;
      console.log(`  - ${track.name} (${track.type}) userCreated=${isUserCreated} hasClips=${hasClips} hasMidiData=${hasMidiData} shouldDisplay=${isUserCreated || hasClips || hasMidiData}`);
      console.log(`      clips=${clipCount}, topLevelClips=${topLevelClips}`);
      if (track.midiData && track.midiData.clips && track.midiData.clips.length > 0) {
        for (const clip of track.midiData.clips.slice(0, 3)) {
          console.log(`      clip: ${clip.pattern} bars ${clip.startBar}-${clip.startBar + clip.lengthBars} notes=${clip.notes?.length ?? 0}`);
        }
      }
    }
    const previousProject = get().currentProject;
    const previousFingerprint = previousProject
      ? fingerprintProject(normalizeProjectClips(previousProject) ?? previousProject)
      : '';

    // When the user switches to a different project (new/open/import), the
    // AIRouter agent's per-session conversation memory must be reset so it
    // doesn't carry the previous project's discussion into the new one.
    // Editing the same project (same id) keeps the buffer intact.
    const isDifferentProject = !previousProject
      || (project !== null && previousProject.id !== project.id);
    if (isDifferentProject) {
      copilotAnthropicMessages.length = 0;
      agentProtections = [];
      agentScratchpad = emptyScratchpad();
    }
    set({
      currentProject: structuredClone(normalizedProject) as MusicProject,
      selectedClipIds: new Set(),
      musicalAttachments: [],
    });
    
    console.log('[AppStore] Final state verification:');
    for (const track of (normalizedProject?.tracks ?? [])) {
      const clips = track.clips ?? [];
      const midiClips = track.midiData?.clips ?? [];
      console.log(`  ${track.name}: clips=${clips.length}, midiData.clips=${midiClips.length}`);
    }
    
    const waveformCache: Record<string, number[]> = {};
    for (const track of (normalizedProject?.tracks ?? [])) {
      if (track.type === 'audio' && track.source) {
        try {
          const api = getDesktopApi();
          const audioData = await api.audio.readAudioFile(track.source);
          if (audioData) {
            console.log('[AppStore] Generating waveform for audio track:', track.name, { bytes: audioData.byteLength });
            const waveformData = await generateWaveformData(audioData, 200);
            waveformCache[track.id] = waveformData;
            console.log('[AppStore] Waveform generated:', track.name, `${waveformData.length} samples`);
          }
        } catch (error) {
          console.warn('[AppStore] Failed to generate waveform for track:', track.name, error);
        }
      }
    }
    if (Object.keys(waveformCache).length > 0) {
      set({ waveformCache: { ...get().waveformCache, ...waveformCache } });
    }
    
    console.log('[AppStore] setCurrentProject END - state updated');
    await reloadAudio(normalizedProject);
  },
  async updateProject(updater, options) {
    const project = get().currentProject;

    if (!project) {
      return false;
    }

    const baseProject = normalizeProjectClips(project) ?? project;
    const nextDraft = updater(baseProject);
    const uncapped = normalizeProjectClips(nextDraft) ?? nextDraft;
    const updatedProject = applyEntitlementTrackCap(baseProject, uncapped);
    const projectChanged = projectsDifferForPersist(baseProject, updatedProject);

    if (!projectChanged) {
      return false;
    }

    const nextProject = {
      ...updatedProject,
      updatedAt: new Date().toISOString()
    };
    
    if (!(options?.skipHistory ?? false) && !agentTransactionActive) {
      const cmd = snapshotCommand(options?.historyLabel ?? 'Project updated', baseProject, nextProject);
      projectHistory.execute(cmd, baseProject);
    }

    set({
      currentProject: nextProject,
      isDirty: true,
      musicalAttachments: pruneStaleMusicalAttachments(get().musicalAttachments, nextProject),
      ...(options?.preserveStatusLine
        ? {}
        : { statusLine: options?.statusLine ?? 'Project updated.' })
    });

      const audioReady =
      get().audioState.isReady && get().audioState.lastLoadedProjectId === nextProject.id;
    const mixerOnly = audioReady && isMixerOnlyProjectChange(baseProject, nextProject);

    if (mixerOnly) {
      audioEngine.syncTrackMixerFromProject(nextProject);
    } else if (options?.keepVoicesReschedule && audioReady) {
      scheduleKeepVoicesReschedule();
    } else {
      await reloadAudio(nextProject);
    }

    scheduleDebouncedAutosave(nextProject);

    return true;
  },
  async addTrack(request = 'other') {
    const config: AddTrackRequest = typeof request === 'string' ? { type: request } : request;
    const entitlement = get().entitlement;
    const maxTracks = trackCapFor(entitlement?.planId, entitlement?.maxTracks);
    const currentCount = get().currentProject?.tracks.length ?? 0;
    if (!canCreateAnotherTrack(currentCount, maxTracks)) {
      set({
        statusLine: `This plan includes ${maxTracks} tracks. You can keep editing this project, and upgrading adds room for more tracks.`
      });
      return;
    }
    const nextTrack = createTrack(config);

    if (!get().currentProject) {
      const blueprint = createProject({ name: 'Untitled Project' });
      const nextProject = {
        ...blueprint,
        tracks: [nextTrack]
      };

      const cmd = snapshotCommand(`Added ${nextTrack.name}`, blueprint, nextProject);
      const after = agentTransactionActive ? nextProject : projectHistory.execute(cmd, blueprint);

      set({
        currentProject: after,
        isDirty: true,
        statusLine: `Added ${nextTrack.name}.`
      });
      await reloadAudio(after);
      return;
    }

    await get().updateProject((project) => ({
      ...project,
      tracks: [...project.tracks, nextTrack]
    }), {
      historyLabel: `Added ${nextTrack.name}`,
      statusLine: `Added ${nextTrack.name}.`
    });
  },
  async removeTrack(trackId) {
    const project = get().currentProject;
    const track = project?.tracks.find((row) => row.id === trackId);
    if (!project || !track) {
      return;
    }

    const trackName = track.name || 'track';
    const removedClipIds = new Set(getTrackClips(track).map((clip) => clip.id));
    const timeline = useTimelineStore.getState();
    if (timeline.selectedTrackId === trackId || timeline.activeClipTrackId === trackId) {
      timeline.clearArrangementFocus();
    }

    set({
      selectedClipIds: new Set([...get().selectedClipIds].filter((clipId) => !removedClipIds.has(clipId))),
      musicalAttachments: pruneStaleMusicalAttachments(
        get().musicalAttachments.filter((item) => item.source !== 'timeline' || item.trackId !== trackId),
        project
      ),
      ...(get().armedTrackId === trackId ? { armedTrackId: null } : {}),
      ...(get().pluginPanelTrackId === trackId ? { pluginPanelTrackId: null } : {}),
      ...(get().automationLaneTrackId === trackId ? { automationLaneTrackId: null } : {})
    });

    const changed = await get().updateProject((next) => ({
      ...next,
      tracks: next.tracks.filter((row) => row.id !== trackId),
      ...(next.sidechain && (next.sidechain.sourceTrackId === trackId || next.sidechain.destTrackId === trackId)
        ? { sidechain: null }
        : {})
    }), {
      historyLabel: `Removed ${trackName}`,
      statusLine: `Removed ${trackName}.`
    });
    if (changed) {
      useToastStore.getState().pushToast(`Removed ${trackName}`);
    }
  },
  async moveTrack(trackId, direction) {
    const currentTracks = get().currentProject?.tracks ?? [];
    const currentIndex = currentTracks.findIndex((track) => track.id === trackId);

    if (currentIndex === -1) {
      return;
    }

    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;

    if (targetIndex < 0 || targetIndex >= currentTracks.length) {
      return;
    }

    const trackName = currentTracks[currentIndex]?.name ?? 'track';

    await get().updateProject((project) => {
      const nextTracks = [...project.tracks];
      const [track] = nextTracks.splice(currentIndex, 1);

      if (!track) {
        return project;
      }

      nextTracks.splice(targetIndex, 0, track);

      return {
        ...project,
        tracks: nextTracks
      };
    }, {
      historyLabel: `Reordered ${trackName}`,
      statusLine: `Moved ${trackName} ${direction}.`
    });
  },
  async updateTrack(trackId, updater) {
    const trackName = get().currentProject?.tracks.find((track) => track.id === trackId)?.name ?? 'track';

    await get().updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((track) => (track.id === trackId ? updater(track) : track))
    }), {
      historyLabel: `Updated ${trackName}`,
      statusLine: `Updated ${trackName}.`
    });
  },
  async setTrackInstrument(trackId, instrumentId) {
    const track = get().currentProject?.tracks.find((item) => item.id === trackId);
    const trackName = track?.name ?? 'track';

    await get().updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((item) =>
        item.id === trackId ? applyTrackInstrumentSelection(item, instrumentId) : item
      )
    }), {
      historyLabel: `Changed ${trackName} instrument`,
      statusLine: `Changed ${trackName} instrument.`
    });
  },
  async toggleTrackMute(trackId) {
    const track = get().currentProject?.tracks.find((t) => t.id === trackId);
    if (!track) {
      return;
    }

    const newMuted = !track.muted;
    const willMute = !newMuted;

    await get().updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, muted: newMuted } : t))
    }), {
      historyLabel: `${willMute ? 'Muted' : 'Unmuted'} ${track.name}`,
      statusLine: `${willMute ? 'Muted' : 'Unmuted'} ${track.name}.`
    });

    await audioEngine.toggleTrackMute(trackId);
  },
  async toggleTrackSolo(trackId) {
    const track = get().currentProject?.tracks.find((t) => t.id === trackId);
    if (!track) {
      return;
    }

    const newSolo = !track.solo;

    await get().updateProject((project) => ({
      ...project,
      tracks: project.tracks.map((t) => (t.id === trackId ? { ...t, solo: newSolo } : t))
    }), {
      historyLabel: `${newSolo ? 'Soloed' : 'Unsoloed'} ${track.name}`,
      statusLine: `${newSolo ? 'Soloed' : 'Unsoloed'} ${track.name}.`
    });

    await audioEngine.toggleTrackSolo(trackId);
  },
  markProjectDirty() {
    set({ isDirty: true });
  },
  clearDirty() {
    set({ isDirty: false });
  },
  async saveCurrentProject(options) {
    const project = get().currentProject;

    if (!project) {
      return false;
    }

    set({
      isSaving: true,
      statusLine: options?.silent ? 'Autosaving project...' : 'Saving project...'
    });

    try {
      const result = await getDesktopApi().project.saveProject(project);

      if (result.success && result.data !== null) {
        await get().setCurrentProject(result.data);
        projectHistory.replaceCurrent(
          result.data,
          projectHistory.getState().current?.label ?? `Saved ${result.data.name}`
        );
        set({
          isDirty: false,
          statusLine: options?.silent ? 'Autosave complete.' : result.message
        });

        if (!options?.silent) {
          void pushProjectThumbnail(result.data);
        }

        return true;
      }

      set({
        statusLine: result.message
      });

      return false;
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unable to save the current project.'
      });

      return false;
    } finally {
      set({ isSaving: false });
    }
  },
  async togglePlayback() {
    try {
      await audioEngine.init();
      const currentProject = get().currentProject;

      if (!get().audioState.isReady && currentProject) {
        await reloadAudio(currentProject);
      }

      if (get().audioState.isPlaying) {
        await audioEngine.pause();
        set({ statusLine: 'Playback paused.' });
        return;
      }

      if (!hasPlayableContent(currentProject)) {
        const hasAudioTracks = currentProject?.tracks.some((track) => Boolean(track.source)) ?? false;
        const message = hasAudioTracks
          ? 'No playable content found. Please check audio tracks.'
          : 'No clips to play yet. Generate music from the prompt or add MIDI content first.';
        set({ statusLine: message });
        return;
      }

      set({ statusLine: 'Preparing playback...' });
      await audioEngine.resumeContext();
      await audioEngine.play();
      set({ statusLine: 'Playback started.' });
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unable to start playback.'
      });
    }
  },
  async toggleClipEditorPlayback(project, track, clip) {
    try {
      await audioEngine.init();
      if (!get().audioState.isPlaying && audioEngine.canResumeClipPreview(clip.id)) {
        set({ statusLine: 'Resuming clip preview...' });
        await audioEngine.resumeContext();
        await audioEngine.resumeClipPreview();
        set({ statusLine: 'Clip preview playing.' });
        return;
      }
      if (get().audioState.isPlaying && audioEngine.isClipPreviewFor(clip.id)) {
        await audioEngine.pause();
        set({ statusLine: 'Clip preview paused.' });
        return;
      }
      if (get().audioState.isPlaying) {
        await audioEngine.pause();
      }
      set({ statusLine: 'Preparing clip preview...' });
      await audioEngine.resumeContext();
      await audioEngine.startClipPreview(project, track, clip);
      set({ statusLine: 'Playing clip in isolation.' });
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unable to play clip preview.'
      });
    }
  },
  async stopPlayback() {
    await audioEngine.stop();
    set({ statusLine: 'Playback stopped.' });
  },
  seekPlayback(bar) {
    audioEngine.seek(bar);
  },
  async undo() {
    const cur = get().currentProject;
    if (!cur) {
      set({ statusLine: 'Nothing to undo.' });
      return;
    }
    const previousProject = projectHistory.undo(cur);

    if (!previousProject) {
      set({ statusLine: 'Nothing to undo.' });
      return;
    }

    await get().setCurrentProject(previousProject);
    set({
      isDirty: true,
      selectedClipIds: new Set(),
      lastAiOperation: null,
      statusLine: `Undid change. ${projectHistory.getState().current?.label ?? 'Previous state restored.'}`
    });
  },
  async redo() {
    const cur = get().currentProject;
    if (!cur) {
      set({ statusLine: 'Nothing to redo.' });
      return;
    }
    const nextProject = projectHistory.redo(cur);

    if (!nextProject) {
      set({ statusLine: 'Nothing to redo.' });
      return;
    }

    await get().setCurrentProject(nextProject);
    set({
      isDirty: true,
      selectedClipIds: new Set(),
      lastAiOperation: null,
      statusLine: `Redid change. ${projectHistory.getState().current?.label ?? 'Next state restored.'}`
    });
  },
  subscribeToMenu() {
    return getDesktopApi().menu.onAction((action) => {
      if (action === 'edit:undo') {
        void get().undo();
        return;
      }

      if (action === 'edit:redo') {
        void get().redo();
        return;
      }

      if (action === 'project:version-history') {
        set({ versionHistoryOpen: true });
        return;
      }

      if (action === 'app:settings') {
        return;
      }

      void get().runProjectAction(action);
    });
  },
  setVersionHistoryOpen(open) {
    set({ versionHistoryOpen: open });
  },
  setExportDialogOpen(open) {
    set({ exportDialogOpen: open });
  },
  dismissMissingAssets() {
    set({ missingAssets: null });
  },
  selectOneClip(clipId, trackId = null) {
    useTimelineStore.setState({ selectedTrackId: trackId });
    set({
      selectedClipIds: clipId ? new Set([clipId]) : new Set()
    });
  },
  toggleClipInSelection(clipId) {
    set((s) => {
      const next = new Set(s.selectedClipIds);
      if (next.has(clipId)) {
        next.delete(clipId);
      } else {
        next.add(clipId);
      }
      return { selectedClipIds: next };
    });
  },
  clearClipSelection() {
    set({ selectedClipIds: new Set() });
  },
  selectAllClips() {
    const project = get().currentProject;
    if (!project) {
      return;
    }
    const ids: string[] = [];
    for (const track of project.tracks) {
      if (!shouldDisplayTrack(track)) {
        continue;
      }
      for (const clip of getTrackClips(track)) {
        ids.push(clip.id);
      }
    }
    set({ selectedClipIds: new Set(ids) });
  },
  applyMarqueeClipSelection(clipIds, additive) {
    set((s) => {
      const next = additive ? new Set(s.selectedClipIds) : new Set<string>();
      clipIds.forEach((id) => next.add(id));
      return { selectedClipIds: next };
    });
  },
  getWaveformForTrack(trackId) {
    return get().waveformCache[trackId];
  }
}));
