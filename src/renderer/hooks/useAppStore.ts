import { create } from 'zustand';
import { validateActions, isExplicitNewSongPrompt } from '../../musicEngine/actionValidator';
import { resolveTrackReferenceFromParameters } from '../../musicEngine/trackReference';

import { applyTrackInstrumentSelection, defaultInstrumentForTrackType } from '@common/audio';
import { PLAN_CATALOG, capProjectTracks, trackCapFor } from '@common/planCatalog';
import { defaultTrackDisplayName } from '@common/trackDisplay';
import { syncClipFields } from '@common/clips';
import { hasPlayableContent } from '@common/playback';
import { getPrimaryClipsUnmerged, getProjectLength, normalizeClip } from '@common/project';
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
import { MUSICAL_EDIT_PLANNER_PROVIDER } from '../../ai/planner/types';
import { buildPromptWithWebResults, parseAtWebDirective } from '@common/webSearchTrigger';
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
import { ReportedGenerationError, shouldReserveServerGeneration, withServerGenerationJob } from '@/lib/billableGeneration';
import {
  buildIsolatedLyriaPrompt,
  GENERATE_INSTRUMENT_SPECS,
  insertFullArrangementMidi,
  insertGeneratedInstrumentClips,
  isGenerateInstrumentPrompt,
  midiExtractionFailMessage,
  beatsPerBarFromTimeSignature,
  insertGeneratedAudioClip,
  insertGeneratedStemTracks,
  normalizeGenerateInstrumentAction,
  toGenerateInstrumentRequest
} from '@common/generateInstrument';
import {
  describeInstrumentGroupResults,
  isGenerateInstrumentGroupPrompt,
  normalizeGroupChild,
  settleGeneratedInstrumentGroup,
  type GenerateInstrumentGroupPlan,
  type InstrumentGroupAttempt,
  InstrumentGroupPartError
} from '@common/generateInstrumentGroup';
import {
  buildArrangementMidi,
  mergeArrangementTracks,
  isFullArrangementPrompt,
  planFullArrangement,
  toFullArrangementRequest,
  type ArrangementFidelityReport,
  type FullArrangementPlan
} from '@common/fullArrangement';
import {
  buildLyriaRequest,
  DEFAULT_GENERATION_MODE,
  lyriaAudioTrackName,
  lyriaSuccessMessage,
  shouldUseLyriaGeneration,
  type GenerationMode
} from '@common/generationMode';
import { partialMidiMessage } from '@common/transcriptionChunks';
import { resolveMusicalAttachments } from '@/lib/resolveMusicalAttachments';
import { applyPreparedStudioLibrary, prepareStudioLibrary, prepareStudioLibraryForPlan } from '@/lib/prepareStudioLibrary';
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
  emptyCreateSongToolsAreUnhandled,
  isEmptyProjectCreateSongPrompt,
  routeUserCommand,
  shouldRunEmptyProjectCopilotTools
} from '../../services/aiCommandRouter';
import {
  applyFollowUpIntent,
  assistantFailureContent,
  buildFollowUpContext,
  changedTrackNames,
  cloneProjectSnapshot,
  composeInterpreterUserPrompt,
  looksLikeSofterFollowUp,
  resolveFollowUpTrackName,
  restoreProjectFromSnapshot,
} from '../../services/chatSession';
import { runLocalAiCommand } from '../../services/aiLocalCommandRunner';
import {
  AiJobAbortError,
  assertAiJobCurrent,
  canCommitAiJob,
  createAiJob,
  isAbortError,
  type AiJob
} from '../../services/aiJob';
import { createProject, executeAIPlan } from '../../services/aiPlan';
import { applyClarificationResponse, clarificationExplanation, isAmbiguousEditPrompt, planAffectedBars, readStringList } from '../../services/editPlan';
import { copilotTrace } from '../../services/copilotTrace';
import {
  compactEditScopeFromActions,
  finalizeAppliedMessage,
  shouldPreviewBeforeCommit,
  userFacingProposalText,
} from '../../services/conversationalEdit';
import { tryGenerateSongViaPfm } from '../../services/projectFoundationGeneration';
import { LAUNCH_BASELINE_SKIP_TANSEN, logLaunchProject } from '../../services/launchGenerationBaseline';
import {
  assertValidCreateSongPlan,
  GENERATION_NO_MUSIC_ERROR,
  projectHasGeneratedMusicalContent
} from '../../services/generationOutput';
import { summarizeProjectDelta } from '../../services/projectDiffSummary';
import { projectHistory, snapshotCommand, type ProjectHistoryEntry } from '../../services/projectHistory';
import { useAudioImportStore } from '@/features/audioImport/useAudioImport';
import { generateWaveformData } from '@/lib/utils';
import { projectThumbnailToUint8Array } from '@/lib/projectThumbnail';
import { useTimelineStore } from '@/hooks/useTimelineStore';
import { executeDawTool, toolResultsForInvocations } from '@/services/dawToolExecutor';
import type { DawToolContext } from '@/services/dawToolExecutor';
import { safeParseMusicalEditProposal } from '../../music-ops/schema';
import { mergeProposalConstraints, mergeUiSelectionIntoProposal, previewMusicalEdit, hasMeasuredMusicalChange } from '../../music-ops/pipeline';
import { fingerprintProject, shouldMarkProposalStale } from '../../music-ops/fingerprint';
import { buildProposalCardSummary } from '../../music-ops/proposalSummary';
import type { EditPreview, MusicalEditProposal } from '../../music-ops/types';
import { haltProposalPlayback, playProposalPreview, stopProposalPreview } from '../services/proposalPlayback';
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

function isEmptyNewSongGeneration(prompt: string, trackCount: number): boolean {
  return trackCount === 0
    && isEmptyProjectCreateSongPrompt(prompt)
    && !isGenerateInstrumentPrompt(prompt);
}

function assertEmptyNewSongOutput(prompt: string, before: MusicProject, after: MusicProject): void {
  if (!isEmptyNewSongGeneration(prompt, before.tracks.length)) {
    return;
  }
  if (!projectHasGeneratedMusicalContent(before, after)) {
    throw new Error(GENERATION_NO_MUSIC_ERROR);
  }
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
  aiJob: AiJob | null;
  cancelActiveAiJob: () => void;
  isInitializing: boolean;
  isLoading: boolean;
  isSaving: boolean;
  lastAction: MenuAction | null;
  lastAIResponse: AIResponse | null;
  lastPrompt: string | null;
  pendingAIPlan: {
    messageId: string;
    actions: import('../../common/types').MusicAction[];
    prompt: string;
    explanation: string;
    affectedTracks: string[];
  } | null;
  pendingEdit: (EditPreview & { messageId: string; prompt: string }) | null;
  committingAiEdit: boolean;
  plannerStatus: AiProviderStatus;
  messages: ChatMessage[];
  statusLine: string;
  lastArrangementFidelity: ArrangementFidelityReport | null;
  waveformCache: Record<string, number[]>;
  missingAssets: MissingAssetRef[] | null;
  versionHistoryOpen: boolean;
  exportDialogOpen: boolean;
  initializeApp: () => Promise<void>;
  runProjectAction: (action: MenuAction) => Promise<boolean>;
  adoptPersistedProject: (project: MusicProject, kind: 'new' | 'open') => Promise<void>;
  sendChatMessage: () => Promise<void>;
  applyPendingAIPlan: () => Promise<void>;
  dismissPendingAIPlan: () => void;
  previewPendingEdit: () => Promise<void>;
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

function resetCopilotConversation(): void {
  copilotAnthropicMessages = [];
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
    return clarificationExplanation();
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

function describeActions(response: AIResponse): string {
  const providerLabel = response.model ? `${response.provider} (${response.model})` : response.provider;
  const highlightedProgression = response.actions.find((action) => Array.isArray(action.parameters.progression))?.parameters.progression;
  const highlightedBassStyle = response.actions.find((action) => typeof action.parameters.bassStyle === 'string')?.parameters.bassStyle;
  const actionSummary = response.actions
    .map((action, index) => {
      const reasoning = action.reasoning ? `\n  Why: ${action.reasoning}` : '';
      return `${index + 1}. ${action.type}\n  Params: ${JSON.stringify(action.parameters)}${reasoning}`;
    })
    .join('\n');

  const warnings = response.warnings && response.warnings.length > 0
    ? `\n\nNotes:\n- ${response.warnings.join('\n- ')}`
    : '';

  const musicSummary = [
    Array.isArray(highlightedProgression) ? `Progression: ${highlightedProgression.join(' - ')}` : null,
    typeof highlightedBassStyle === 'string' ? `Bassline: ${highlightedBassStyle}` : null
  ].filter(Boolean).join('\n');

  return `${response.explanation}\n\nProvider: ${providerLabel}${musicSummary ? `\n${musicSummary}` : ''}\n\nAI plan:\n${actionSummary}${warnings}`;
}

function describeGenerationDebug(project: MusicProject): string {
  const summary = project.metadata.aiDebugSummary as
    | {
      appliedActionCount?: number;
      progression?: string[];
      regeneratedTracks?: string[];
      drumNoteCountBefore?: number;
      drumNoteCountAfter?: number;
      drumNoteDelta?: number;
    }
    | undefined;

  if (!summary) {
    return '';
  }

  const lines = ['Generation debug:'];
  if (Array.isArray(summary.regeneratedTracks) && summary.regeneratedTracks.length > 0) {
    lines.push(
      `Regenerated MIDI for ${summary.regeneratedTracks.join(', ')}. Chord progression: ${(summary.progression ?? []).join(' -> ') || 'n/a'}. Drum notes: ${summary.drumNoteCountAfter ?? 0}`
    );
  }
  lines.push(`Applied actions: ${summary.appliedActionCount ?? 0}`);

  if (Array.isArray(summary.progression) && summary.progression.length > 0) {
    lines.push(`Progression: ${summary.progression.join(' -> ')}`);
  }

  if (Array.isArray(summary.regeneratedTracks) && summary.regeneratedTracks.length > 0) {
    lines.push(`Regenerated tracks: ${summary.regeneratedTracks.join(', ')}`);
  }

  if (typeof summary.drumNoteDelta === 'number') {
    lines.push(
      `Drum note count increased from ${summary.drumNoteCountBefore ?? 0} to ${summary.drumNoteCountAfter ?? 0}`
    );
  }

  return lines.join('\n');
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

const COPILOT_DISPLAY_MODEL = 'anthropic/claude-sonnet-4';

function formatCopilotToolLabel(
  tool: { name: string; input: Record<string, unknown> },
  project: MusicProject | null
): string {
  const trName = (id: string) => project?.tracks.find((t) => t.id === id)?.name ?? 'track';
  switch (tool.name) {
    case 'generateMIDI': {
      const sb = Number(tool.input.startBar ?? 1);
      const lb = Number(tool.input.lengthBars ?? 1);
      const end = sb + Math.max(1, lb) - 1;
      return `${tool.name} on "${trName(String(tool.input.trackId ?? ''))}" (bars ${sb}–${end})`;
    }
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
      return `insert MIDI clip on "${trName(String(tool.input.trackId ?? ''))}"`;
    case 'searchLibraryInstruments':
      return `search instruments: "${String(tool.input.query ?? '')}"`;
    case 'setTrackInstrument':
      return `set instrument on "${trName(String(tool.input.trackId ?? ''))}"`;
    case 'explainSelection':
      return tool.name;
    default:
      return tool.name;
  }
}

function buildDawToolContext(): DawToolContext {
  return {
    getProject: () => useAppStore.getState().currentProject,
    updateProject: (updater, options) => {
      assertPromptStillActive();
      if (promptSession) {
        promptSession.mutated = true;
      }
      return useAppStore.getState().updateProject(updater, options);
    },
    addTrack: (request) => {
      assertPromptStillActive();
      if (promptSession) {
        promptSession.mutated = true;
      }
      return useAppStore.getState().addTrack(request);
    },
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
    getSelectedClipIds: () => useAppStore.getState().selectedClipIds
  };
}

async function tryAnthropicCopilotWithTools(
  displayPrompt: string,
  snapshot: MusicProject,
  nextMessages: ChatMessage[],
  copilotFirstUserTurn: string = displayPrompt
): Promise<boolean> {
  const release = useAppStore.getState().appInfo;
  if (!desktopCloudLlmEnabled(release)) {
    return false;
  }
  const api = getDesktopApi();
  if (!hasElectronBridge() || typeof api.ai.copilotRound !== 'function') {
    return false;
  }

  const userIdx = copilotAnthropicMessages.length;
  const ownerJobId = promptSession?.jobId;
  copilotAnthropicMessages.push({ role: 'user', content: copilotFirstUserTurn });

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

    let lastModel = COPILOT_DISPLAY_MODEL;
    const allToolCards: CopilotToolCard[] = [];
    const maxRounds = 18;

    for (let round = 0; round < maxRounds; round += 1) {
      const projectNow = useAppStore.getState().currentProject ?? snapshot;
      const playhead = useAppStore.getState().audioState?.currentPlayhead ?? 0;
      const selected = useAppStore.getState().selectedClipIds;
      const enrichedProject: MusicProject = {
        ...projectNow,
        metadata: {
          ...projectNow.metadata,
          copilotPlayheadBar: playhead + 1,
          copilotSelectedClipIds: [...selected] as unknown as JsonValue,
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

      const roundResult = await api.ai.copilotRound(
        enrichedProject,
        copilotAnthropicMessages,
        promptRequestOptions()
      );
      if (roundResult.cancelled) {
        throw new AiJobAbortError();
      }
      assertPromptStillActive();

      if (!roundResult.success || !roundResult.data) {
        copilotAnthropicMessages.splice(userIdx);
        return false;
      }

      const { stopReason, assistantText, toolUses, model } = roundResult.data;
      if (typeof model === 'string' && model.length > 0) {
        lastModel = model;
      }

      const mergedAssistant = [assistantText, roundStreamBuf].filter(Boolean).join('\n\n').trim();
      fullExplanation = [fullExplanation, mergedAssistant].filter(Boolean).join('\n\n').trim();

      useAppStore.setState({
        copilotStreamText: fullExplanation || null,
        copilotAwaitingFirstToken: false,
        copilotActiveToolCards: [...allToolCards]
      });

      copilotAnthropicMessages.push(roundResult.data.content);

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
          try {
            strings.push(await executeDawTool(tu.name, tu.input, ctx));
            const card = allToolCards.find((c) => c.id === tu.id);
            if (card) card.status = 'done';
          } catch (err) {
            if (isAbortError(err)) {
              throw err;
            }
            strings.push(err instanceof Error ? err.message : 'Tool error');
            const card = allToolCards.find((c) => c.id === tu.id);
            if (card) card.status = 'error';
          }
          useAppStore.setState({ copilotActiveToolCards: [...allToolCards] });
        }

        copilotAnthropicMessages.push(...toolResultsForInvocations(toolUses, strings));
        continue;
      }

      break;
    }

    const projectAfter = useAppStore.getState().currentProject ?? snapshot;
    if (
      emptyCreateSongToolsAreUnhandled(
        displayPrompt,
        snapshot.tracks.length,
        projectHasGeneratedMusicalContent(snapshot, projectAfter)
      )
    ) {
      copilotAnthropicMessages.splice(userIdx);
      return false;
    }

    const diffLines = summarizeProjectDelta(snapshot, projectAfter);

    projectHistory.execute(
      snapshotCommand(createHistoryLabelFromPrompt(displayPrompt), snapshot, projectAfter),
      snapshot
    );

    useAppStore.setState((state) => ({
      messages: [
        ...nextMessages,
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: fullExplanation || 'Done.',
          createdAt: new Date().toISOString(),
          affectedTracks: changedTrackNames(snapshot, projectAfter),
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
        affectedTracks: changedTrackNames(snapshot, projectAfter),
        changes: [],
        explanation: fullExplanation || 'Done.',
        provider: 'anthropic',
        model: lastModel
      },
      statusLine: 'Copilot finished.'
    }));

    return true;
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    copilotAnthropicMessages.splice(userIdx);
    return false;
  } finally {
    streamUnsub?.();
    const current = useAppStore.getState().aiJob;
    if (!ownerJobId || !current || current.id === ownerJobId) {
      useAppStore.setState({
        copilotStreamText: null,
        copilotAwaitingFirstToken: false,
        copilotToolsWorking: false,
        copilotActiveToolCards: []
      });
    }
  }
}

async function commitGenerateInstrumentAction(input: {
  prompt: string;
  snapshot: MusicProject;
  action: MusicAction;
  aiResponse: AIResponse;
  recordChat?: boolean;
}): Promise<void> {
  const api = getDesktopApi();
  const playhead = useAppStore.getState().audioState.currentPlayhead ?? 0;
  const selectedTrackId = useTimelineStore.getState().selectedTrackId;
  const parameters: Record<string, unknown> = {
    ...(input.action.parameters as Record<string, unknown>)
  };
  if (selectedTrackId && typeof parameters.trackId !== 'string') {
    parameters.trackId = selectedTrackId;
  }
  const normalized = normalizeGenerateInstrumentAction(parameters, input.prompt, input.snapshot, {
    playheadBars0: playhead
  });
  const isolatedPrompt = buildIsolatedLyriaPrompt({
    instrument: normalized.instrument,
    stylePrompt: normalized.prompt,
    key: normalized.key,
    bpm: normalized.bpm,
    bars: normalized.bars,
    monophonic: normalized.monophonic,
    ...(normalized.requestedBpm != null ? { requestedBpm: normalized.requestedBpm } : {}),
    ...(normalized.requestedKey ? { requestedKey: normalized.requestedKey } : {})
  });
  const generationGroupId = crypto.randomUUID();
  const unsub = api.ai.onGenerateInstrumentProgress?.((event) => {
    const stage: GenerationStage =
      event.stage === 'complete' ? 'ready' : event.stage === 'error' ? 'error' : event.stage;
    useAppStore.setState({
      generationStage: stage,
      statusLine: event.message
    });
  });

  useTimelineStore.getState().beginAiHighlight();
  useAppStore.setState({
    generationStage: 'preparing_prompt',
    statusLine: 'Preparing prompt'
  });

  try {
    const result = ensureAiResult(await api.ai.generateInstrument(
      toGenerateInstrumentRequest(normalized, isolatedPrompt, generationGroupId, {
        ...(input.snapshot.filePath ? { projectFilePath: input.snapshot.filePath } : {}),
        timeSignature: input.snapshot.timeSignature
      }),
      promptRequestOptions()
    ));
    if (!result.success || result.data === null) {
      throw new Error(result.error ?? result.message);
    }

    useAppStore.setState({
      generationStage: 'creating_track',
      statusLine: 'Creating editable track'
    });
    if (result.data.midiFailed || result.data.notes.length === 0) {
      throw new Error(midiExtractionFailMessage(result.data.midiSkipReason));
    }
    const inserted = insertGeneratedInstrumentClips(input.snapshot, {
      generationGroupId: result.data.generationGroupId,
      audioFilePath: result.data.audio.filePath,
      alignedDurationSec: result.data.alignedDurationSec,
      sampleRate: result.data.audio.sampleRate,
      notes: result.data.notes,
      midiFailed: result.data.midiFailed,
      action: normalized,
      ...(typeof result.data.audio.originalDurationSec === 'number'
        ? { originalDurationSec: result.data.audio.originalDurationSec }
        : {}),
      ...(result.data.transcriptionProvider
        ? { transcriptionProvider: result.data.transcriptionProvider }
        : {}),
      ...(result.data.transcriptionJobId ? { transcriptionJobId: result.data.transcriptionJobId } : {}),
      ...(result.data.midiSkipReason ? { midiSkipReason: result.data.midiSkipReason } : {}),
      ...(result.data.timingApplied ? { timingApplied: result.data.timingApplied } : {}),
      ...(typeof result.data.tempoBpm === 'number' ? { tempoBpm: result.data.tempoBpm } : {})
    });
    const nextProject = applyEntitlementTrackCap(input.snapshot, inserted.project);
    await commitPromptProject(nextProject);
    projectHistory.execute(
      snapshotCommand(createHistoryLabelFromPrompt(input.prompt), input.snapshot, nextProject),
      input.snapshot
    );
    if (inserted.midiInserted && inserted.midiClipId && inserted.midiTrackId) {
      useTimelineStore.getState().openClipEditor(inserted.midiClipId, inserted.midiTrackId);
      useAppStore.setState({ selectedClipIds: new Set([inserted.midiClipId]) });
    }
    const diffLines = summarizeProjectDelta(input.snapshot, nextProject);
    const finalizedResponse = finalizeAIResponse({
      ...input.aiResponse,
      actions: [input.action],
      explanation: diffLines.length > 0 ? diffLines.join(' ') : input.aiResponse.explanation
    }, nextProject, '');
    if (input.recordChat !== false) {
      pushAssistantMessage(finalizedResponse, diffLines);
    }
    useTimelineStore.getState().endAiHighlight();
    useAppStore.setState({
      isDirty: true,
      generationStage: 'ready',
      lastAIResponse: finalizedResponse,
      lastPrompt: input.prompt,
      statusLine: 'Playback ready. Editable MIDI part committed.'
    });
  } catch (error) {
    useTimelineStore.getState().clearAiHighlight();
    throw error;
  } finally {
    unsub?.();
  }
}

async function commitSelectedLyriaGeneration(input: {
  prompt: string;
  snapshot: MusicProject;
  generationMode: GenerationMode;
}): Promise<void> {
  const plan = buildLyriaRequest(input.prompt, input.generationMode);
  const bpm = plan.statedBpm ?? input.snapshot.bpm;
  const key = plan.statedKey ?? input.snapshot.key;
  const applyProjectBpmKey = input.snapshot.tracks.length === 0 && (plan.statedBpm != null || plan.statedKey != null);
  const api = getDesktopApi();
  const generationGroupId = crypto.randomUUID();
  const unsub = api.ai.onGenerateInstrumentProgress?.((event) => {
    const stage: GenerationStage =
      event.stage === 'complete' ? 'ready' : event.stage === 'error' ? 'error' : event.stage;
    useAppStore.setState({
      generationStage: stage,
      statusLine: event.message
    });
  });
  useTimelineStore.getState().beginAiHighlight();
  useAppStore.setState({
    generationStage: 'generating_audio',
    statusLine: plan.output === 'midi' ? 'Generating arrangement' : 'Generating audio'
  });
  try {
    const beatsPerBar = beatsPerBarFromTimeSignature(input.snapshot.timeSignature);
    console.info('Stem generation mode:', plan.generationMode);
    const result = ensureAiResult(await api.ai.generateInstrument({
      prompt: plan.userPrompt,
      isolatedPrompt: plan.lyriaPrompt,
      instrument: 'piano',
      key,
      bpm,
      bars: plan.bars ?? 0,
      monophonic: false,
      generationGroupId,
      generationMode: plan.generationMode,
      ...(plan.output === 'midi' ? { mode: 'arrangement' as const } : {}),
      ...(plan.useSourceDuration ? { useSourceDuration: true } : {}),
      ...(plan.requestedDurationSec != null ? { requestedDurationSec: plan.requestedDurationSec } : {}),
      ...(input.snapshot.filePath ? { projectFilePath: input.snapshot.filePath } : {}),
      ...(beatsPerBar !== 4 ? { beatsPerBar } : {})
    }, promptRequestOptions()));
    if (!result.success || result.data === null) {
      throw new Error(result.error ?? result.message);
    }
    const spanBars = result.data.arrangementBars ?? plan.bars ?? 0;
    if (plan.generationMode === 'stems') {
      console.info('[STEMS] Inserting 6 tracks');
      const stems = result.data.stems;
      if (!stems) {
        throw new Error('Stem separation did not return all six stems.');
      }
      const inserted = insertGeneratedStemTracks(input.snapshot, {
        prompt: plan.userPrompt,
        bars: spanBars,
        bpm,
        key,
        startBar: 1,
        applyProjectBpmKey,
        generationGroupId,
        sourceWavPath: result.data.audio.filePath,
        stems
      });
      if (!inserted.committed || inserted.trackIds.length !== 6) {
        throw new Error('Stem separation did not return all six stems.');
      }
      const capped = applyEntitlementTrackCap(input.snapshot, inserted.project);
      if (capped.tracks.length !== inserted.project.tracks.length) {
        throw new Error('This plan cannot fit six stem tracks. Remove tracks or upgrade, then try again.');
      }
      await commitPromptProject(capped);
      projectHistory.execute(
        snapshotCommand(createHistoryLabelFromPrompt(input.prompt), input.snapshot, capped),
        input.snapshot
      );
      useAppStore.setState({ selectedClipIds: new Set(inserted.clipIds) });
      const explanation = lyriaSuccessMessage('stems');
      const finalizedResponse = finalizeAIResponse({
        actions: [],
        affectedBars: [],
        affectedTracks: inserted.trackIds,
        changes: [explanation],
        explanation,
        provider: 'anthropic'
      }, capped, '');
      pushAssistantMessage(finalizedResponse, [explanation]);
      useTimelineStore.getState().endAiHighlight();
      useAppStore.setState({
        isDirty: true,
        generationStage: 'ready',
        lastAIResponse: finalizedResponse,
        lastPrompt: input.prompt,
        statusLine: 'Done'
      });
      console.info('[STEMS] Commit complete');
      return;
    }
    if (plan.output === 'audio') {
      const inserted = insertGeneratedAudioClip(input.snapshot, {
        prompt: plan.userPrompt,
        bars: spanBars,
        bpm,
        key,
        startBar: 1,
        applyProjectBpmKey,
        generationGroupId,
        audioFilePath: result.data.audio.filePath,
        alignedDurationSec: result.data.alignedDurationSec,
        ...(typeof result.data.audio.originalDurationSec === 'number'
          ? { originalDurationSec: result.data.audio.originalDurationSec }
          : {}),
        generationMode: plan.generationMode === 'midi' ? 'wav' : plan.generationMode,
        trackName: lyriaAudioTrackName(plan.generationMode)
      });
      if (!inserted.committed || !inserted.trackId || !inserted.clipId) {
        throw new Error('I generated the audio, but couldn\'t add it to the timeline.');
      }
      const nextProject = applyEntitlementTrackCap(input.snapshot, inserted.project);
      await commitPromptProject(nextProject);
      projectHistory.execute(
        snapshotCommand(createHistoryLabelFromPrompt(input.prompt), input.snapshot, nextProject),
        input.snapshot
      );
      useAppStore.setState({ selectedClipIds: new Set([inserted.clipId]) });
      const explanation = lyriaSuccessMessage(plan.generationMode);
      const finalizedResponse = finalizeAIResponse({
        actions: [],
        affectedBars: [],
        affectedTracks: [inserted.trackId],
        changes: [explanation],
        explanation,
        provider: 'anthropic'
      }, nextProject, '');
      pushAssistantMessage(finalizedResponse, [explanation]);
      useTimelineStore.getState().endAiHighlight();
      useAppStore.setState({
        isDirty: true,
        generationStage: 'ready',
        lastAIResponse: finalizedResponse,
        lastPrompt: input.prompt,
        statusLine: explanation
      });
      return;
    }

    const built = buildArrangementMidi({
      parts: result.data.arrangementParts ?? [],
      bpm,
      bars: spanBars,
      ...(result.data.timingApplied ? { timingApplied: result.data.timingApplied } : {}),
      ...(result.data.transcriptionFidelity
        ? {
          stitch: {
            removedDuringStitch: result.data.transcriptionFidelity.removedDuringStitch,
            instruments: result.data.transcriptionFidelity.instruments
          }
        }
        : {})
    });
    console.info('[arrangement] transcription fidelity', built.fidelity);
    const parts = mergeArrangementTracks(built.parts);
    const gaps = result.data.transcriptionGaps ?? [];
    if (parts.length === 0) {
      throw new Error('I generated the arrangement, but couldn\'t convert it completely into editable MIDI.');
    }
    const inserted = insertFullArrangementMidi(input.snapshot, {
      parts,
      prompt: plan.userPrompt,
      bars: spanBars,
      bpm,
      key,
      startBar: 1,
      applyProjectBpmKey,
      generationGroupId,
      audioFilePath: result.data.audio.filePath,
      alignedDurationSec: result.data.alignedDurationSec,
      ...(typeof result.data.audio.originalDurationSec === 'number'
        ? { originalDurationSec: result.data.audio.originalDurationSec }
        : {}),
      ...(result.data.transcriptionProvider
        ? { transcriptionProvider: result.data.transcriptionProvider }
        : {}),
      ...(result.data.transcriptionJobId ? { transcriptionJobId: result.data.transcriptionJobId } : {}),
      ...(result.data.transcriptionChunks ? { transcriptionChunks: result.data.transcriptionChunks } : {})
    });
    if (!inserted.committed) {
      throw new Error(midiExtractionFailMessage(result.data.midiSkipReason));
    }
    const nextProject = applyEntitlementTrackCap(input.snapshot, inserted.project);
    await commitPromptProject(nextProject);
    projectHistory.execute(
      snapshotCommand(createHistoryLabelFromPrompt(input.prompt), input.snapshot, nextProject),
      input.snapshot
    );
    const clipId = inserted.clipIds[0];
    const trackId = inserted.trackIds[0];
    if (clipId && trackId) {
      useTimelineStore.getState().openClipEditor(clipId, trackId);
      useAppStore.setState({ selectedClipIds: new Set(inserted.clipIds) });
    }
    const sourceSec = result.data.audio.originalDurationSec ?? result.data.alignedDurationSec;
    const explanation = gaps.length > 0
      ? partialMidiMessage(gaps, sourceSec)
      : lyriaSuccessMessage('midi');
    const finalizedResponse = finalizeAIResponse({
      actions: [],
      affectedBars: [],
      affectedTracks: inserted.trackIds,
      changes: [explanation],
      explanation,
      provider: 'anthropic'
    }, nextProject, '');
    pushAssistantMessage(finalizedResponse, [explanation]);
    useTimelineStore.getState().endAiHighlight();
    useAppStore.setState({
      isDirty: true,
      generationStage: 'ready',
      lastAIResponse: finalizedResponse,
      lastPrompt: input.prompt,
      lastArrangementFidelity: built.fidelity,
      statusLine: explanation
    });
  } catch (error) {
    useTimelineStore.getState().clearAiHighlight();
    throw error;
  } finally {
    unsub?.();
  }
}

async function commitFullArrangement(input: {
  prompt: string;
  snapshot: MusicProject;
  plan: FullArrangementPlan;
}): Promise<void> {
  const api = getDesktopApi();
  const generationGroupId = crypto.randomUUID();
  const unsub = api.ai.onGenerateInstrumentProgress?.((event) => {
    const stage: GenerationStage =
      event.stage === 'complete' ? 'ready' : event.stage === 'error' ? 'error' : event.stage;
    useAppStore.setState({
      generationStage: stage,
      statusLine: event.message
    });
  });
  useTimelineStore.getState().beginAiHighlight();
  useAppStore.setState({
    generationStage: 'generating_audio',
    statusLine: 'Generating arrangement'
  });
  try {
    const result = ensureAiResult(await api.ai.generateInstrument(
      toFullArrangementRequest(input.plan, generationGroupId, {
        ...(input.snapshot.filePath ? { projectFilePath: input.snapshot.filePath } : {}),
        timeSignature: input.snapshot.timeSignature
      }),
      promptRequestOptions()
    ));
    if (!result.success || result.data === null) {
      throw new Error(result.error ?? result.message);
    }
    const arrangementBars = result.data.arrangementBars ?? input.plan.bars ?? 0;
    const built = buildArrangementMidi({
      parts: result.data.arrangementParts ?? [],
      bpm: input.plan.bpm,
      bars: arrangementBars,
      ...(result.data.timingApplied ? { timingApplied: result.data.timingApplied } : {}),
      ...(result.data.transcriptionFidelity
        ? {
          stitch: {
            removedDuringStitch: result.data.transcriptionFidelity.removedDuringStitch,
            instruments: result.data.transcriptionFidelity.instruments
          }
        }
        : {})
    });
    console.info('[arrangement] transcription fidelity', built.fidelity);
    const parts = mergeArrangementTracks(built.parts);
    const legacyGaps = result.data.transcriptionGaps ?? [];
    if (parts.length === 0) {
      throw new Error('I generated the arrangement, but couldn\'t convert it completely into editable MIDI.');
    }
    const inserted = insertFullArrangementMidi(input.snapshot, {
      parts,
      prompt: input.plan.prompt,
      bars: arrangementBars,
      bpm: input.plan.bpm,
      key: input.plan.key,
      startBar: input.plan.startBar,
      applyProjectBpmKey: input.plan.applyProjectBpmKey,
      generationGroupId,
      audioFilePath: result.data.audio.filePath,
      alignedDurationSec: result.data.alignedDurationSec,
      ...(typeof result.data.audio.originalDurationSec === 'number'
        ? { originalDurationSec: result.data.audio.originalDurationSec }
        : {}),
      ...(result.data.transcriptionProvider
        ? { transcriptionProvider: result.data.transcriptionProvider }
        : {}),
      ...(result.data.transcriptionJobId ? { transcriptionJobId: result.data.transcriptionJobId } : {}),
      ...(result.data.transcriptionChunks ? { transcriptionChunks: result.data.transcriptionChunks } : {})
    });
    if (!inserted.committed) {
      throw new Error(midiExtractionFailMessage(result.data.midiSkipReason));
    }
    const nextProject = applyEntitlementTrackCap(input.snapshot, inserted.project);
    await commitPromptProject(nextProject);
    projectHistory.execute(
      snapshotCommand(createHistoryLabelFromPrompt(input.prompt), input.snapshot, nextProject),
      input.snapshot
    );
    const clipId = inserted.clipIds[0];
    const trackId = inserted.trackIds[0];
    if (clipId && trackId) {
      useTimelineStore.getState().openClipEditor(clipId, trackId);
      useAppStore.setState({ selectedClipIds: new Set(inserted.clipIds) });
    }
    const names = parts.map((part) => part.displayName);
    const legacySourceSec = result.data.audio.originalDurationSec ?? result.data.alignedDurationSec;
    const explanation = legacyGaps.length > 0
      ? partialMidiMessage(legacyGaps, legacySourceSec)
      : names.length === 1
        ? `Added ${names[0]}.`
        : `Added ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`;
    const finalizedResponse = finalizeAIResponse({
      actions: [],
      affectedBars: [],
      affectedTracks: inserted.trackIds,
      changes: [explanation],
      explanation,
      provider: 'anthropic'
    }, nextProject, '');
    pushAssistantMessage(finalizedResponse, [explanation]);
    useTimelineStore.getState().endAiHighlight();
    useAppStore.setState({
      isDirty: true,
      generationStage: 'ready',
      lastAIResponse: finalizedResponse,
      lastPrompt: input.prompt,
      lastArrangementFidelity: built.fidelity,
      statusLine: 'Playback ready. Editable MIDI arrangement committed.'
    });
  } catch (error) {
    useTimelineStore.getState().clearAiHighlight();
    throw error;
  } finally {
    unsub?.();
  }
}

async function commitGenerateInstrumentGroup(input: {
  prompt: string;
  snapshot: MusicProject;
  plan: GenerateInstrumentGroupPlan;
}): Promise<void> {
  const api = getDesktopApi();
  const parentGroupId = crypto.randomUUID();
  const attempts: InstrumentGroupAttempt[] = [];
  useTimelineStore.getState().beginAiHighlight();
  useAppStore.setState({
    generationStage: 'preparing_prompt',
    statusLine: 'Preparing instrument parts'
  });

  try {
    for (const part of input.plan.instruments) {
      assertPromptStillActive();
      const displayName = GENERATE_INSTRUMENT_SPECS[part.instrument].displayName;
      try {
        const action = normalizeGroupChild(input.plan, part, input.snapshot);
        const isolatedPrompt = buildIsolatedLyriaPrompt({
          instrument: action.instrument,
          stylePrompt: action.prompt,
          key: action.key,
          bpm: action.bpm,
          bars: action.bars,
          monophonic: action.monophonic
        });
        const childId = crypto.randomUUID();
        useAppStore.setState({
          generationStage: 'generating_audio',
          statusLine: `Generating ${displayName}`
        });
        const result = ensureAiResult(await api.ai.generateInstrument(
          toGenerateInstrumentRequest(action, isolatedPrompt, parentGroupId, {
            ...(input.snapshot.filePath ? { projectFilePath: input.snapshot.filePath } : {}),
            timeSignature: input.snapshot.timeSignature
          }),
          promptRequestOptions()
        ));
        if (!result.success || result.data === null || result.data.midiFailed || result.data.notes.length === 0) {
          attempts.push({
            instrument: part.instrument,
            failed: true,
            reason: result.success ? 'mirelo_conversion_failed' : 'generation_failed',
            notes: []
          });
          continue;
        }
        attempts.push({
          instrument: part.instrument,
          action,
          notes: result.data.notes,
          audioFilePath: result.data.audio.filePath,
          alignedDurationSec: result.data.alignedDurationSec,
          sampleRate: result.data.audio.sampleRate,
          generationGroupId: parentGroupId,
          generationChildId: childId,
          ...(typeof result.data.audio.originalDurationSec === 'number'
            ? { originalDurationSec: result.data.audio.originalDurationSec }
            : {}),
          ...(result.data.transcriptionProvider
            ? { transcriptionProvider: result.data.transcriptionProvider }
            : {}),
          ...(result.data.transcriptionJobId ? { transcriptionJobId: result.data.transcriptionJobId } : {})
        });
      } catch (error) {
        if (isAbortError(error)) {
          throw error;
        }
        attempts.push({
          instrument: part.instrument,
          failed: true,
          reason: error instanceof InstrumentGroupPartError ? 'instrument_mismatch' : 'generation_failed',
          notes: []
        });
      }
    }

    const settled = settleGeneratedInstrumentGroup(input.snapshot, input.plan, attempts);
    const summary = describeInstrumentGroupResults(settled.results);
    if (!settled.committed) {
      throw new Error(summary);
    }
    const nextProject = applyEntitlementTrackCap(input.snapshot, settled.project);
    await commitPromptProject(nextProject);
    projectHistory.execute(
      snapshotCommand(createHistoryLabelFromPrompt(input.prompt), input.snapshot, nextProject),
      input.snapshot
    );
    const groupedClips = nextProject.tracks.flatMap((track) => (
      getTrackClips(track).filter((clip) => clip.generationGroupId === parentGroupId)
    ));
    const lastClip = groupedClips[groupedClips.length - 1];
    if (lastClip) {
      useTimelineStore.getState().openClipEditor(lastClip.id, lastClip.trackId);
      useAppStore.setState({ selectedClipIds: new Set([lastClip.id]) });
    }
    const diffLines = summarizeProjectDelta(input.snapshot, nextProject);
    const action = {
      type: 'generate_instrument_group' as const,
      parameters: {
        bars: input.plan.bars,
        bpm: input.plan.bpm,
        key: input.plan.key,
        instruments: input.plan.instruments.map((part) => ({
          instrument: part.instrument,
          prompt: part.prompt
        }))
      }
    };
    const finalizedResponse = finalizeAIResponse({
      actions: [action],
      affectedBars: [],
      affectedTracks: [],
      changes: [],
      explanation: summary,
      provider: 'anthropic'
    }, nextProject, '');
    pushAssistantMessage(finalizedResponse, diffLines);
    useTimelineStore.getState().endAiHighlight();
    useAppStore.setState({
      isDirty: true,
      generationStage: 'ready',
      lastAIResponse: finalizedResponse,
      lastPrompt: input.prompt,
      statusLine: summary
    });
  } catch (error) {
    useTimelineStore.getState().clearAiHighlight();
    throw error;
  }
}

type PromptSession = {
  jobId: string;
  before: MusicProject | null;
  projectWasAbsent: boolean;
  historyCursor: number;
  mutated: boolean;
  reverted: boolean;
};

let promptSession: PromptSession | null = null;

function assertPromptStillActive(): void {
  if (!promptSession) {
    return;
  }
  assertAiJobCurrent(useAppStore.getState().aiJob, promptSession.jobId);
}

function promptRequestOptions(): { jobId: string } | undefined {
  return promptSession ? { jobId: promptSession.jobId } : undefined;
}

function revertPromptMutation(jobId: string): void {
  const session = promptSession;
  if (!session || session.jobId !== jobId || session.reverted || !session.mutated) {
    return;
  }
  const current = useAppStore.getState().aiJob;
  if (current && current.id !== jobId) {
    return;
  }
  session.reverted = true;
  projectHistory.revertTo(session.historyCursor);
  if (session.before) {
    void useAppStore.getState().setCurrentProject(restoreProjectFromSnapshot(session.before));
  } else if (session.projectWasAbsent) {
    useAppStore.setState({ currentProject: null });
  }
}

async function commitPromptProject(next: MusicProject): Promise<void> {
  const session = promptSession;
  if (session) {
    assertPromptStillActive();
    session.mutated = true;
  }
  await useAppStore.getState().setCurrentProject(next);
  if (!session) {
    return;
  }
  if (canCommitAiJob(useAppStore.getState().aiJob, session.jobId)) {
    return;
  }
  if (useAppStore.getState().aiJob?.id !== session.jobId) {
    throw new AiJobAbortError();
  }
  revertPromptMutation(session.jobId);
  throw new AiJobAbortError();
}

function ensureAiResult<T extends { cancelled?: boolean }>(result: T): T {
  if (result.cancelled) {
    throw new AiJobAbortError();
  }
  assertPromptStillActive();
  return result;
}

async function executePrompt(
  prompt: string,
  attachmentOverride?: MusicalPromptAttachment[]
): Promise<void> {
  const api = getDesktopApi();
  const identities = attachmentOverride ?? useAppStore.getState().musicalAttachments;

  const webDirectiveQuery = parseAtWebDirective(prompt);
  let augmentedPromptForLlm = prompt;
  const webExtras: Partial<Pick<ChatMessage, 'webSearchResults' | 'webSearchQuery' | 'webSearchError'>> = {};

  if (webDirectiveQuery) {
    const searchRes = await api.webSearch(webDirectiveQuery);
    webExtras.webSearchQuery = webDirectiveQuery;
    webExtras.webSearchResults = searchRes.results ?? [];
    if (typeof searchRes.error === 'string' && searchRes.error.length > 0) {
      webExtras.webSearchError = searchRes.error;
    }

    const passError =
      typeof searchRes.error === 'string' &&
      searchRes.error.length > 0 &&
      (searchRes.results?.length ?? 0) === 0
        ? searchRes.error
        : undefined;
    augmentedPromptForLlm = buildPromptWithWebResults(
      prompt,
      webDirectiveQuery,
      searchRes.results ?? [],
      passError
    );
  }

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
    ...useAppStore.getState().messages.map((message) => (
      message.pendingApply
        ? { ...message, pendingApply: false, content: `${message.content}\n\n(Not applied.)` }
        : message
    )),
    createMessage('user', prompt, {
      ...(webDirectiveQuery ? webExtras : {}),
      ...(storedIdentities.length > 0 ? { musicalAttachments: storedIdentities } : {})
    })
  ];
  let snapshotForUndo: MusicProject | null = null;

  if (audioEngine.isPreviewingProposal()) {
    await stopProposalPreview();
  }
  useTimelineStore.getState().clearAiHighlight();

  const beforeProject = useAppStore.getState().currentProject;
  const aiJob = createAiJob(prompt);
  promptSession = {
    jobId: aiJob.id,
    before: beforeProject ? cloneProjectSnapshot(beforeProject) : null,
    projectWasAbsent: beforeProject === null,
    historyCursor: projectHistory.mark(),
    mutated: false,
    reverted: false
  };
  let settled: 'completed' | 'failed' | 'cancelled' = 'completed';

  useAppStore.setState({
    draft: '',
    musicalAttachments: [],
    lastMusicalAttachments: storedIdentities,
    messages: nextMessages,
    aiJob,
    isGenerating: true,
    generationStage: 'interpreting',
    statusLine: 'Understanding your project...',
    pendingAIPlan: null,
    pendingEdit: null
  });

  try {
    const snapshot = useAppStore.getState().currentProject;
    if (!snapshot) {
      throw new Error('No project state after ensureProject.');
    }
    snapshotForUndo = cloneProjectSnapshot(snapshot);
    let project = snapshot;

    let preparedLibrary: Awaited<ReturnType<typeof prepareStudioLibrary>> | undefined;
    // Catalog text ("groove", "drums", …) must not be part of the user request.
    // Intent checks treat that appendix as the prompt and skip generate_instrument.
    const nativeMidi = useAppStore.getState().generationMode === 'midi';
    if (nativeMidi || (!isGenerateInstrumentPrompt(prompt) && !isGenerateInstrumentGroupPrompt(prompt) && !isFullArrangementPrompt(prompt))) {
      try {
        preparedLibrary = await prepareStudioLibrary(prompt, snapshot);
        if (preparedLibrary.promptBlock) {
          augmentedPromptForLlm = `${augmentedPromptForLlm}\n\n${preparedLibrary.promptBlock}`;
        }
      } catch {
        preparedLibrary = undefined;
      }
    }
    const studioLibraryOption = preparedLibrary?.hydration.clips.length
      ? { studioLibrary: preparedLibrary.hydration }
      : {};

    const followUp = buildFollowUpContext(nextMessages, prompt);
    const resolvedFollowUpTrack = resolveFollowUpTrackName(
      prompt,
      snapshot,
      followUp.lastAffectedTracks
    );
    const skipCopilotForResolvedFollowUp = Boolean(
      resolvedFollowUpTrack && looksLikeSofterFollowUp(prompt)
    );

    const route = routeUserCommand(prompt, snapshot);
    copilotTrace('routeUserCommand', {
      routeKind: route.kind,
      tracks: snapshot.tracks.map((track) => ({ id: track.id, name: track.name, type: track.type })),
    });

    if (route.kind === 'unknown') {
      useTimelineStore.getState().clearAiHighlight();
      useAppStore.setState({
        messages: [...nextMessages, createMessage(
          'assistant',
          "I couldn't match that to a studio command. Try describing a song to create, or a specific edit such as adding an instrument."
        )],
        generationStage: 'ready',
        statusLine: 'Try one of the suggested commands, or describe a full song to create.'
      });
      return;
    }

    if (route.kind === 'undo_last' || route.kind === 'redo_last') {
      if (route.kind === 'undo_last') {
        await useAppStore.getState().undo();
      } else {
        await useAppStore.getState().redo();
      }
      const summary = route.kind === 'undo_last'
        ? 'Undid the last committed edit.'
        : 'Redid the last edit.';
      useAppStore.setState({
        messages: [...nextMessages, createMessage('assistant', summary)],
        generationStage: 'ready',
        lastPrompt: prompt,
      });
      return;
    }

    const runStudioWork = async () => {
    const generationMode = useAppStore.getState().generationMode;
    if (shouldUseLyriaGeneration(prompt, generationMode)) {
      await commitSelectedLyriaGeneration({
        prompt,
        snapshot,
        generationMode
      });
      return;
    }
    if (generationMode !== 'midi') {
      const arrangementPlan = planFullArrangement(prompt, snapshot);
      if (arrangementPlan) {
        await commitFullArrangement({ prompt, snapshot, plan: arrangementPlan });
        return;
      }
    }
    if (route.kind !== 'delegate_llm') {
      useTimelineStore.getState().beginAiHighlight();
      useAppStore.setState({
        generationStage: 'applying',
        statusLine: 'Applying command...'
      });
      try {
        assertPromptStillActive();
        const result = await runLocalAiCommand(route, snapshot, prompt, aiJob.controller.signal);
        assertPromptStillActive();
        const diffLines = summarizeProjectDelta(snapshot, result.project);

        if (result.transport === 'stop') {
          useAppStore.getState().stopPlayback();
        }
        if (result.loopRegionBars) {
          useTimelineStore.getState().setPlaybackLoop(result.loopRegionBars);
        }

        useAppStore.setState({
          generationStage: 'loading_audio',
          statusLine: 'Loading instruments and audio preview...'
        });

        await commitPromptProject(result.project);
        useTimelineStore.getState().endAiHighlight();

        if (result.transport === 'play' && !useAppStore.getState().audioState.isPlaying) {
          await useAppStore.getState().togglePlayback();
        }

        const assistantMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: result.assistantSummary,
          createdAt: new Date().toISOString(),
          ...(diffLines.length > 0 ? { projectDiffSummary: diffLines } : {})
        };

        useAppStore.setState({
          messages: [...nextMessages, assistantMsg],
          isDirty: true,
          generationStage: 'ready',
          lastPrompt: prompt,
          statusLine: 'Command applied.'
        });
        return;
      } catch (localErr) {
        if (isAbortError(localErr)) {
          throw localErr;
        }
        useTimelineStore.getState().clearAiHighlight();
        if (snapshotForUndo !== null) {
          await useAppStore.getState().setCurrentProject(restoreProjectFromSnapshot(snapshotForUndo));
        }
        const msg = localErr instanceof Error ? localErr.message : 'Command failed.';
        const retryable = route.kind === 'regenerate_bass' || route.kind === 'add_melody_instrument';
        let failedTrackName: string | undefined;

        if (route.kind === 'regenerate_bass') {
          failedTrackName =
            snapshot.tracks.find(
              (tr) => tr.type === 'bass' || tr.type === 'sub_bass' || tr.type === 'synth_bass'
            )?.name ?? 'Bass';
        } else if (route.kind === 'add_melody_instrument') {
          failedTrackName = route.instrumentName;
        }

        const copilotError: NonNullable<ChatMessage['copilotError']> = { message: msg };
        if (retryable) {
          copilotError.retryable = true;
          copilotError.retryPrompt = prompt;
        }
        if (failedTrackName !== undefined && failedTrackName.length > 0) {
          copilotError.failedTrackName = failedTrackName;
        }

        useAppStore.setState({
          generationStage: 'error',
          messages: [
            ...nextMessages,
            {
              id: crypto.randomUUID(),
              role: 'assistant',
              content: assistantFailureContent(msg),
              createdAt: new Date().toISOString(),
              copilotError
            }
          ],
          statusLine: msg
        });
        throw new ReportedGenerationError();
      }
    }

    if (
      route.kind === 'delegate_llm' &&
      shouldRunEmptyProjectCopilotTools(
        snapshot.tracks.length,
        prompt,
        skipCopilotForResolvedFollowUp
      )
    ) {
      copilotTrace('interpreter path', { path: 'anthropic_tools_empty_project' });
      useTimelineStore.getState().beginAiHighlight();
      const copilotHandled = await tryAnthropicCopilotWithTools(
        prompt,
        snapshot,
        nextMessages,
        composeInterpreterUserPrompt(augmentedPromptForLlm, followUp)
      );
      if (copilotHandled) {
        useTimelineStore.getState().endAiHighlight();
        return;
      }
      useTimelineStore.getState().clearAiHighlight();
    }

    const liveProject = useAppStore.getState().currentProject ?? snapshot;
    project = liveProject;
    copilotTrace('interpreter path', {
      path: 'interpretPrompt',
      tracks: liveProject.tracks.map((track) => ({ id: track.id, name: track.name, type: track.type })),
    });

    if (
      desktopCloudLlmEnabled(useAppStore.getState().appInfo) &&
      liveProject.tracks.length > 0 &&
      !isExplicitNewSongPrompt(prompt) &&
      !isGenerateInstrumentPrompt(prompt) &&
      !isFullArrangementPrompt(prompt)
    ) {
      const timeline = useTimelineStore.getState();
      const liveState = useAppStore.getState();
      const planResult = ensureAiResult(await api.ai.planMusicalEdit({
        prompt: composeInterpreterUserPrompt(augmentedPromptForLlm, followUp),
        project: liveProject,
        ...(promptRequestOptions() ?? {}),
        provider: MUSICAL_EDIT_PLANNER_PROVIDER,
        selectedTrackIds: timeline.selectedTrackId ? [timeline.selectedTrackId] : [],
        selectedClipIds: explicitClips.length > 0 ? explicitClips.map((clip) => clip.clipId) : [...liveState.selectedClipIds],
        ...(explicitClips.length > 0 ? { explicitClips } : {}),
        focusedSectionId: timeline.focusedSectionId,
        playbackLoop: timeline.playbackLoop,
        playheadBar: liveState.audioState.currentPlayhead
      }));
      if (!planResult.success || planResult.data === null) {
        throw new Error(planResult.error ?? planResult.message);
      }
      const rawPlannerJson = 'rawPlannerJson' in planResult.data
        ? planResult.data.rawPlannerJson
        : undefined;
      const latestProject = normalizeProjectClips(useAppStore.getState().currentProject) ?? liveProject;
      const proposal = mergeUiSelectionIntoProposal(
        prompt,
        mergeProposalConstraints(
          prompt,
          latestProject,
          proposalFromPlanResult(planResult.data)
        ),
        {
          project: latestProject,
          selectedTrackId: timeline.selectedTrackId,
          selectedClipIds: [...liveState.selectedClipIds],
          focusedSectionId: timeline.focusedSectionId,
          playbackLoop: timeline.playbackLoop
        }
      );
      const preview = previewMusicalEdit(latestProject, proposal, prompt, resolved);
      const messageId = crypto.randomUUID();
      const pendingMessage: ChatMessage = {
        id: messageId,
        role: 'assistant',
        content: preview.status === 'clarification'
          ? (preview.proposal.clarificationQuestion ?? proposal.explanation)
          : preview.status === 'invalid'
            ? (preview.compileError ?? 'This edit could not be applied.')
            : '',
        createdAt: new Date().toISOString(),
        pendingApply: preview.status === 'preview'
      };
      const clipIds = [
        ...preview.affected.clipIdsModified,
        ...preview.affected.clipIdsAdded
      ];
      highlightProposedEdit(latestProject, proposal, clipIds);
      const statusLine = preview.status === 'invalid'
        ? 'Edit proposal failed constraint checks.'
        : preview.status === 'clarification'
          ? 'Need a bit more detail before proposing an edit.'
          : 'Review the proposed edit, then Keep.';
      const actionType = proposal.changes.map((change) => change.kind).join(', ') || '(none)';
      console.info(`action type: ${actionType}`);
      console.info(`schema validation: ${preview.status === 'invalid' ? 'FAIL' : 'PASS'}`);
      console.info('project mutation: PENDING');
      useAppStore.setState((state) => ({
        messages: [...state.messages, pendingMessage],
        pendingEdit: { ...preview, messageId, prompt, ...(rawPlannerJson !== undefined ? { rawPlannerJson } : {}) },
        lastPrompt: prompt,
        generationStage: 'ready',
        statusLine
      }));
      return;
    }

    const interpretation = ensureAiResult(await api.ai.interpretPrompt(
      composeInterpreterUserPrompt(augmentedPromptForLlm, followUp),
      liveProject,
      promptRequestOptions()
    ));

    if (!interpretation.success || interpretation.data === null) {
      projectHistory.discardLastUndoPointIfUnchanged();
      throw new Error(interpretation.error ?? interpretation.message);
    }

    const planData = interpretation.data;
    copilotTrace('raw interpreter actions', planData.actions.map((action) => ({
      type: action.type,
      trackId: action.parameters.trackId,
      trackName: action.parameters.trackName,
      trackType: action.parameters.trackType,
      allowedTrackIds: action.parameters.allowedTrackIds,
      protectTrackIds: action.parameters.protectTrackIds,
    })));
    interpretation.data = applyFollowUpIntent(prompt, liveProject, followUp, planData);
    if (isAmbiguousEditPrompt(prompt) || interpretation.data.actions.length === 0) {
      interpretation.data = applyClarificationResponse(interpretation.data);
    }
    const aiResponse = interpretation.data;

    useAppStore.setState({
      generationStage: 'applying',
      lastAIResponse: interpretation.data,
      lastPrompt: prompt,
      statusLine: 'Applying AI composition plan...'
    });

    const isEmptyProject = !project.tracks || project.tracks.length === 0;
    const validated = validateActions(interpretation.data.actions, project, prompt);
    copilotTrace('finalized actions', validated.actions.map((action) => ({
      type: action.type,
      trackId: action.parameters.trackId,
      trackName: action.parameters.trackName,
      trackType: action.parameters.trackType,
      allowedTrackIds: readStringList(action.parameters as Record<string, unknown>, 'allowedTrackIds'),
      protectTrackIds: readStringList(action.parameters as Record<string, unknown>, 'protectTrackIds'),
      allowedBarRange: action.parameters.allowedBarRange,
    })));
    const createSongAction = interpretation.data.actions.find((action) => action.type === 'create_song');
    const emptyNewSong = isEmptyNewSongGeneration(prompt, snapshot.tracks.length);

    console.log('[TRACE:useAppStore] interpretation.data.actions:');
    for (const action of interpretation.data.actions) {
      console.log('  action.type:', action.type);
      if (action.type === 'create_song') {
        console.log('    parameters.tracks:', JSON.stringify(action.parameters.tracks));
        console.log('    instrumentMode:', action.instrumentMode);
        console.log('    allowedInstruments:', action.allowedInstruments);
      }
    }

    if (emptyNewSong) {
      assertValidCreateSongPlan(interpretation.data.actions);
      assertValidCreateSongPlan(validated.actions);
    } else if (
      isEmptyProject &&
      createSongAction &&
      !validated.actions.find((action) => action.type === 'create_song')
    ) {
      validated.actions.unshift(createSongAction);
    }

    const rejectionNote = validated.rejectedTypes.length > 0
      ? `\n\n(Blocked ${validated.rejectedTypes.join(', ')} to preserve existing project structure)`
      : '';

    if (validated.actions.length === 0) {
      const clarified = applyClarificationResponse({
        ...interpretation.data,
        actions: [],
      });
      useTimelineStore.getState().clearAiHighlight();
      pushAssistantMessage(clarified);
      useAppStore.setState({
        generationStage: 'ready',
        lastAIResponse: clarified,
        statusLine: 'Need a more specific edit.',
      });
      return;
    }

    const generateInstrumentAction = validated.actions.find((action) => action.type === 'generate_instrument');
    if (generateInstrumentAction && useAppStore.getState().generationMode !== 'midi') {
      await commitGenerateInstrumentAction({
        prompt,
        snapshot: liveProject,
        action: generateInstrumentAction,
        aiResponse: {
          ...aiResponse,
          actions: [generateInstrumentAction]
        }
      });
      return;
    }

    if (shouldPreviewBeforeCommit(project, validated.actions)) {
      const proposal = userFacingProposalText({
        ...aiResponse,
        actions: validated.actions,
        explanation: aiResponse.explanation,
      }, project);
      const messageId = crypto.randomUUID();
      const pendingMessage: ChatMessage = {
        ...createAssistantMessage({
          ...aiResponse,
          actions: validated.actions,
          explanation: proposal,
        }),
        id: messageId,
        content: proposal,
        pendingApply: true,
        editScope: compactEditScopeFromActions(validated.actions, project),
      };
      useTimelineStore.getState().clearAiHighlight();
      useAppStore.setState((state) => ({
        messages: [...state.messages, pendingMessage],
        pendingAIPlan: {
          messageId,
          actions: validated.actions,
          prompt,
          explanation: proposal,
          affectedTracks: aiResponse.affectedTracks,
        },
        lastAIResponse: aiResponse,
        lastPrompt: prompt,
        generationStage: 'ready',
        statusLine: 'Review the proposed edit, then Apply.',
      }));
      return;
    }

    const validatedCreateSongAction = validated.actions.find((action) => action.type === 'create_song');
    const workingSnapshot = cloneProjectSnapshot(snapshot);
    let nextProject: MusicProject;
    let committedViaPfm = false;

    if (validatedCreateSongAction) {
      console.log('[TRACE:useAppStore] validatedCreateSongAction.parameters.tracks:', JSON.stringify(validatedCreateSongAction.parameters.tracks));
      try {
        preparedLibrary = await prepareStudioLibraryForPlan(
          prompt,
          snapshot,
          validatedCreateSongAction.parameters
        );
      } catch {
        /* keep the prompt-time library ranking */
      }
      const studioLibraryForSong = preparedLibrary?.hydration.clips.length
        ? { studioLibrary: preparedLibrary.hydration }
        : studioLibraryOption;
      useTimelineStore.getState().beginAiHighlight();
      useAppStore.setState({
        generationStage: 'generating',
        statusLine: 'Loading Producer Brain...'
      });

      const plannerId =
        interpretation.data.provider === 'gemini' ||
        interpretation.data.provider === 'openai' ||
        interpretation.data.provider === 'anthropic'
          ? interpretation.data.provider
          : 'deterministic';

      const pfmResult = await tryGenerateSongViaPfm(validatedCreateSongAction, prompt, {
        planner: {
          id: plannerId,
          ...(interpretation.data.model ? { model: interpretation.data.model } : {})
        },
        generate: (request) => api.ai.generateProjectFoundation(request, promptRequestOptions())
      });

      if (pfmResult.source === 'pfm' && pfmResult.project) {
        console.log('[ProducerBrain] Using Project Foundation Model project');
        useAppStore.setState({
          generationStage: 'loading_audio',
          statusLine: `PFM ready (score ${pfmResult.validation?.score ?? '—'}/100). Opening timeline...`
        });

        const followUps = validated.actions.filter((a) => a.type !== 'create_song');
        let projectFromPfm = applyPreparedStudioLibrary(pfmResult.project, preparedLibrary, prompt);
        if (followUps.length > 0) {
          const follow = executeAIPlan(projectFromPfm, followUps, {
            historyLabel: createHistoryLabelFromPrompt(prompt),
            userPrompt: prompt,
            recordHistory: false,
            signal: aiJob.controller.signal,
            ...studioLibraryForSong
          });
          projectFromPfm = follow.project;
        }

        nextProject = applyEntitlementTrackCap(snapshot, projectFromPfm);
        committedViaPfm = true;
      } else {
        const skippedTansen = pfmResult.fallbackReason === LAUNCH_BASELINE_SKIP_TANSEN;
        console.log(
          skippedTansen
            ? '[LaunchBaseline] Using core-music full-song generator'
            : `[ProducerBrain] Falling back to rule composer: ${pfmResult.fallbackReason ?? 'unknown'}`
        );
        useAppStore.setState({
          generationStage: 'applying',
          statusLine: skippedTansen
            ? 'Generating MIDI arrangement...'
            : `PFM unavailable (${pfmResult.fallbackReason ?? 'fallback'}) — using rule composer...`
        });

        const createdProject = createProject(
          validatedCreateSongAction.parameters,
          workingSnapshot
        );
        createdProject.metadata = {
          ...createdProject.metadata,
          generationSource: 'core-music',
          launchBaseline: true,
        };
        console.log('[AI Pipeline] createProject called', createdProject);
        console.log('[AI Pipeline] createProject track count:', createdProject.tracks.length);
        useAppStore.setState({
          generationStage: 'generating',
          statusLine: 'Generating MIDI arrangement...'
        });
        const execution = executeAIPlan(createdProject, validated.actions, {
          historyLabel: createHistoryLabelFromPrompt(prompt),
          userPrompt: prompt,
          recordHistory: false,
          signal: aiJob.controller.signal,
          ...studioLibraryForSong
        });
        nextProject = applyEntitlementTrackCap(snapshot, execution.project);
      }
    } else {
      useTimelineStore.getState().beginAiHighlight();
      const execution = executeAIPlan(project, validated.actions, {
        historyLabel: createHistoryLabelFromPrompt(prompt),
        userPrompt: prompt,
        recordHistory: false,
        signal: aiJob.controller.signal,
        ...studioLibraryOption
      });
      nextProject = applyEntitlementTrackCap(snapshot, execution.project);
    }

    console.log('[AppStore] executeAIPlan result:');
    console.log('  PROJECT AFTER AI:', nextProject.name);
    console.log('  TRACK COUNT:', nextProject?.tracks?.length ?? 0);
    for (const track of (nextProject?.tracks ?? [])) {
      console.log(`    - ${track.name} (${track.type})`);
    }
    logLaunchProject('create_song_committed', nextProject, { committedViaPfm });

    assertEmptyNewSongOutput(prompt, snapshot, nextProject);

    useAppStore.setState({
      generationStage: 'loading_audio',
      statusLine: 'Loading instruments and audio preview...'
    });

    await commitPromptProject(nextProject);
    projectHistory.execute(
      snapshotCommand(createHistoryLabelFromPrompt(prompt), snapshot, nextProject),
      snapshot
    );
    useTimelineStore.getState().endAiHighlight();

    const diffLines = summarizeProjectDelta(snapshot, nextProject);
    const plannedBars = planAffectedBars(validated.actions);
    const finalizedResponse = finalizeAIResponse({
      ...interpretation.data,
      actions: validated.actions,
      explanation: diffLines.length > 0
        ? diffLines.join(' ')
        : interpretation.data.explanation,
      affectedTracks: uniqueStrings([
        ...interpretation.data.affectedTracks,
        ...changedTrackNames(snapshot, nextProject)
      ]),
      ...(plannedBars && plannedBars.length > 0 ? { affectedBars: plannedBars } : {}),
    }, nextProject, rejectionNote);
    pushAssistantMessage(finalizedResponse, diffLines);

    useAppStore.setState({
      isDirty: true,
      generationStage: 'ready',
      lastAIResponse: finalizedResponse,
      statusLine: committedViaPfm
        ? 'Playback ready. Project Foundation Model arrangement committed.'
        : 'Playback ready. AI arrangement committed.'
    });
    };

    if (shouldReserveServerGeneration(route.kind, snapshot.tracks.length, prompt, useAppStore.getState().generationMode)) {
      const userMessage = nextMessages[nextMessages.length - 1];
      await withServerGenerationJob(
        {
          prompt,
          project: snapshot,
          idempotencyKey: `ai-turn:${userMessage?.id ?? crypto.randomUUID()}`,
          generationMode: useAppStore.getState().generationMode
        },
        runStudioWork
      );
    } else {
      await runStudioWork();
    }
  } catch (error) {
    useTimelineStore.getState().clearAiHighlight();
    if (isAbortError(error)) {
      settled = 'cancelled';
      revertPromptMutation(aiJob.id);
      const current = useAppStore.getState().aiJob;
      if (current?.id === aiJob.id && current.status === 'running') {
        useAppStore.setState({
          aiJob: { ...current, status: 'cancelled' },
          isGenerating: false,
          generationStage: 'ready',
          statusLine: 'Cancelled',
          copilotStreamText: null,
          copilotAwaitingFirstToken: false,
          copilotToolsWorking: false,
          copilotActiveToolCards: []
        });
      }
      return;
    }

    settled = 'failed';
    const currentJob = useAppStore.getState().aiJob;
    const ownsFailure = !currentJob || currentJob.id === aiJob.id;
    if (snapshotForUndo !== null && ownsFailure && !(error instanceof ReportedGenerationError)) {
      await useAppStore.getState().setCurrentProject(restoreProjectFromSnapshot(snapshotForUndo));
      projectHistory.discardLastUndoPointIfUnchanged();
    }

    if (error instanceof ReportedGenerationError || !ownsFailure) {
      return;
    }

    const errMsg = error instanceof Error ? error.message : 'Unknown error.';

    useAppStore.setState({
      generationStage: 'error',
      messages: [...nextMessages, createMessage('assistant', assistantFailureContent(errMsg))],
      statusLine: errMsg
    });
  } finally {
    const current = useAppStore.getState().aiJob;
    if (current?.id === aiJob.id) {
      useAppStore.setState({
        isGenerating: false,
        aiJob: current.status === 'running' ? { ...current, status: settled } : current,
        copilotStreamText: null,
        copilotAwaitingFirstToken: false,
        copilotToolsWorking: false,
        copilotActiveToolCards: []
      });
    }
    if (promptSession?.jobId === aiJob.id) {
      promptSession = null;
    }
    void getDesktopApi().ai.finishJob(aiJob.id);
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
  aiJob: null,
  isInitializing: false,
  isLoading: false,
  isSaving: false,
  lastAction: null,
  lastAIResponse: null,
  lastPrompt: null,
  pendingAIPlan: null,
  pendingEdit: null,
  committingAiEdit: false,
  plannerStatus: { gemini: false, openai: false, anthropic: false },
  messages: INITIAL_MESSAGES,
  selectedClipIds: new Set<string>(),
  statusLine: 'Ready for the first prompt.',
  lastArrangementFidelity: null,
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
    editLimit: PLAN_CATALOG.free.editLimit,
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
    const job = get().aiJob;

    if (draft.length === 0 || (job && (job.status === 'running' || job.status === 'cancelling'))) {
      return;
    }

    await executePrompt(draft);
  },
  cancelActiveAiJob() {
    const job = get().aiJob;
    if (!job || (job.status !== 'running' && job.status !== 'cancelling')) {
      return;
    }
    set({ aiJob: { ...job, status: 'cancelling' } });
    job.controller.abort();
    void getDesktopApi().ai.cancelJob(job.id);
    revertPromptMutation(job.id);
    set((state) => {
      let lastUser = -1;
      state.messages.forEach((message, index) => {
        if (message.role === 'user') {
          lastUser = index;
        }
      });
      return {
        aiJob: state.aiJob?.id === job.id ? { ...state.aiJob, status: 'cancelled' as const } : state.aiJob,
        isGenerating: state.aiJob?.id === job.id ? false : state.isGenerating,
        generationStage: state.aiJob?.id === job.id ? 'ready' as const : state.generationStage,
        statusLine: state.aiJob?.id === job.id ? 'Cancelled' : state.statusLine,
        copilotStreamText: null,
        copilotAwaitingFirstToken: false,
        copilotToolsWorking: false,
        copilotActiveToolCards: [],
        messages: state.messages.map((message, index) => (
          index === lastUser && message.content === job.prompt
            ? { ...message, cancelled: true }
            : message
        ))
      };
    });
  },
  async applyPendingAIPlan() {
    const pendingEdit = get().pendingEdit;
    if (pendingEdit) {
      const failKeep = (status: 'stale' | 'invalid', commitFailure: string) => {
        console.info('project mutation: FAIL');
        haltProposalPlayback();
        set({
          pendingEdit: { ...pendingEdit, status, commitFailure },
          statusLine: commitFailure,
          committingAiEdit: false,
          isGenerating: false
        });
      };

      if (pendingEdit.status === 'invalid') {
        failKeep('invalid', pendingEdit.commitFailure ?? 'Cannot keep an invalid edit.');
        return;
      }
      if (pendingEdit.status === 'clarification') {
        haltProposalPlayback();
        set({ statusLine: 'Answer the clarification before keeping.' });
        return;
      }

      const before = normalizeProjectClips(get().currentProject) ?? get().currentProject;
      if (!before) {
        failKeep('invalid', 'Nothing to keep.');
        return;
      }
      if (pendingEdit.status === 'stale' || fingerprintProject(before) !== pendingEdit.baseFingerprint) {
        failKeep('stale', 'The project changed.');
        return;
      }
      if (!hasMeasuredMusicalChange(before, pendingEdit.proposedProject, pendingEdit.affected)) {
        failKeep('invalid', 'Nothing musical changed in this proposal.');
        return;
      }
      for (const mutation of pendingEdit.mutations) {
        if (!('trackId' in mutation) || typeof mutation.trackId !== 'string') {
          continue;
        }
        const existsBefore = before.tracks.some((track) => track.id === mutation.trackId);
        const creating = mutation.type === 'addTrack'
          || (mutation.type === 'generatePattern' && Boolean(mutation.createTrack))
          || (!existsBefore && pendingEdit.proposedProject.tracks.some((track) => track.id === mutation.trackId));
        if (!creating && !existsBefore) {
          failKeep('stale', 'This proposal references a track that no longer exists.');
          return;
        }
      }

      haltProposalPlayback();
      set({
        committingAiEdit: true,
        isGenerating: true,
        generationStage: 'applying',
        statusLine: 'Keeping musical edit...'
      });
      try {
        const live = normalizeProjectClips(get().currentProject) ?? get().currentProject;
        if (!live || fingerprintProject(live) !== pendingEdit.baseFingerprint) {
          failKeep('stale', 'The project changed.');
          return;
        }
        const proposed = applyEntitlementTrackCap(before, pendingEdit.proposedProject);
        await get().setCurrentProject(proposed);
        console.info('project mutation: PASS');
        projectHistory.execute(
          snapshotCommand(createHistoryLabelFromPrompt(pendingEdit.prompt), before, proposed),
          before
        );
        const summary = buildProposalCardSummary(
          before,
          proposed,
          pendingEdit.proposal,
          pendingEdit.mutations,
          pendingEdit.affected,
          pendingEdit.prompt
        );
        const recap = summary.changing.length > 0
          ? `Kept: ${summary.changing.map((item) => `${item.trackName} — ${item.description.toLowerCase()}`).join('; ')}`
          : 'Kept the proposed edit.';
        set((state) => ({
          messages: state.messages.map((message) => (
            message.id === pendingEdit.messageId
              ? {
                  ...message,
                  pendingApply: false,
                  content: recap
                }
              : message
          )),
          pendingEdit: null,
          isDirty: true,
          generationStage: 'ready',
          statusLine: 'Playback ready. AI edit committed.'
        }));
        useTimelineStore.getState().endAiHighlight();
        focusFirstAffectedClip(proposed, [
          ...pendingEdit.affected.clipIdsModified,
          ...pendingEdit.affected.clipIdsAdded
        ]);
      } catch (error) {
        haltProposalPlayback();
        const msg = error instanceof Error ? error.message : 'Keep failed.';
        set({
          generationStage: 'error',
          statusLine: msg,
          pendingEdit: get().pendingEdit
            ? { ...get().pendingEdit!, commitFailure: msg }
            : get().pendingEdit
        });
      } finally {
        set({ isGenerating: false, committingAiEdit: false });
      }
      return;
    }
    const pending = get().pendingAIPlan;
    const snapshot = get().currentProject;
    if (!pending || !snapshot) {
      set({ statusLine: 'Nothing to apply.' });
      return;
    }
    const generateInstrumentAction = pending.actions.find((action) => action.type === 'generate_instrument');
    if (generateInstrumentAction) {
      set({ isGenerating: true, generationStage: 'applying', statusLine: 'Generating instrument...' });
      const snapshotForUndo = cloneProjectSnapshot(snapshot);
      try {
        await commitGenerateInstrumentAction({
          prompt: pending.prompt,
          snapshot,
          action: generateInstrumentAction,
          aiResponse: {
            actions: [generateInstrumentAction],
            explanation: pending.explanation,
            changes: [],
            affectedTracks: pending.affectedTracks,
            affectedBars: [],
            provider: 'gemini',
            model: 'pending-apply'
          },
          recordChat: false
        });
        const after = get().currentProject ?? snapshot;
        const applied = finalizeAppliedMessage({
          llmExplanation: pending.explanation,
          claimedTracks: pending.affectedTracks,
          before: snapshot,
          after
        });
        set((state) => ({
          messages: state.messages.map((message) => (
            message.id === pending.messageId
              ? {
                  ...message,
                  pendingApply: false,
                  content: applied.content,
                  projectDiffSummary: applied.projectDiffSummary,
                  affectedTracks: uniqueStrings([
                    ...pending.affectedTracks,
                    ...changedTrackNames(snapshot, after)
                  ])
                }
              : message
          )),
          pendingAIPlan: null,
          isDirty: true,
          generationStage: 'ready',
          statusLine: applied.projectDiffSummary.length > 0
            ? 'Playback ready. Instrument clip committed.'
            : 'Applied, but nothing musical changed.'
        }));
      } catch (error) {
        await get().setCurrentProject(restoreProjectFromSnapshot(snapshotForUndo));
        const msg = error instanceof Error ? error.message : 'Apply failed.';
        set((state) => ({
          generationStage: 'error',
          messages: [
            ...state.messages,
            createMessage('assistant', assistantFailureContent(msg))
          ],
          statusLine: msg
        }));
      } finally {
        set({ isGenerating: false });
      }
      return;
    }
    set({ isGenerating: true, generationStage: 'applying', statusLine: 'Applying proposed edit...' });
    const snapshotForUndo = cloneProjectSnapshot(snapshot);
    try {
      let studioLibraryOption = {};
      try {
        const prepared = await prepareStudioLibrary(pending.prompt, snapshot);
        if (prepared.hydration.clips.length > 0) {
          studioLibraryOption = { studioLibrary: prepared.hydration };
        }
      } catch {
        studioLibraryOption = {};
      }
      const execution = executeAIPlan(snapshot, pending.actions, {
        historyLabel: createHistoryLabelFromPrompt(pending.prompt),
        userPrompt: pending.prompt,
        recordHistory: false,
        ...studioLibraryOption
      });
      const nextProject = applyEntitlementTrackCap(snapshot, execution.project);
      await get().setCurrentProject(nextProject);
      projectHistory.execute(
        snapshotCommand(createHistoryLabelFromPrompt(pending.prompt), snapshot, nextProject),
        snapshot
      );
      const applied = finalizeAppliedMessage({
        llmExplanation: pending.explanation,
        claimedTracks: pending.affectedTracks,
        before: snapshot,
        after: nextProject,
      });
      set((state) => ({
        messages: state.messages.map((message) => (
          message.id === pending.messageId
            ? {
                ...message,
                pendingApply: false,
                content: applied.content,
                projectDiffSummary: applied.projectDiffSummary,
                affectedTracks: uniqueStrings([
                  ...pending.affectedTracks,
                  ...changedTrackNames(snapshot, nextProject),
                ]),
              }
            : message
        )),
        pendingAIPlan: null,
        isDirty: true,
        generationStage: 'ready',
        statusLine: applied.projectDiffSummary.length > 0
          ? 'Playback ready. AI edit committed.'
          : 'Applied, but nothing musical changed.',
      }));
    } catch (error) {
      await get().setCurrentProject(restoreProjectFromSnapshot(snapshotForUndo));
      const msg = error instanceof Error ? error.message : 'Apply failed.';
      set((state) => ({
        generationStage: 'error',
        messages: [
          ...state.messages,
          createMessage('assistant', assistantFailureContent(msg)),
        ],
        statusLine: msg,
      }));
    } finally {
      set({ isGenerating: false });
    }
  },
  dismissPendingAIPlan() {
    const pendingEdit = get().pendingEdit;
    if (pendingEdit) {
      if (audioEngine.isPreviewingProposal()) {
        void stopProposalPreview();
      }
      set((state) => ({
        pendingEdit: null,
        messages: state.messages.map((message) => (
          message.id === pendingEdit.messageId
            ? { ...message, pendingApply: false, content: message.content || '(Not kept.)' }
            : message
        )),
        statusLine: 'Proposed edit dismissed.'
      }));
      useTimelineStore.getState().clearAiHighlight();
      useTimelineStore.getState().setFocusedSection(null);
      return;
    }
    const pending = get().pendingAIPlan;
    set((state) => ({
      pendingAIPlan: null,
      messages: state.messages.map((message) => (
        pending && message.id === pending.messageId
          ? { ...message, pendingApply: false, content: `${message.content}\n\n(Not applied.)` }
          : message
      )),
      statusLine: 'Proposed edit dismissed.',
    }));
  },
  async previewPendingEdit() {
    const pendingEdit = get().pendingEdit;
    if (!pendingEdit || pendingEdit.status !== 'preview') {
      return;
    }
    try {
      if (audioEngine.isPreviewingProposal()) {
        await stopProposalPreview();
        set({ statusLine: 'Proposal preview stopped.' });
        return;
      }
      await audioEngine.init();
      await playProposalPreview(pendingEdit.proposedProject, pendingEdit.affected.barRange);
      set({ statusLine: 'Previewing proposed edit.' });
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unable to preview proposed edit.'
      });
    }
  },
  async sendMutationPrompt(prompt) {
    const job = get().aiJob;
    if (get().isGenerating || (job && (job.status === 'running' || job.status === 'cancelling')) || !prompt.trim()) {
      return;
    }

    await executePrompt(prompt);
  },
  async regenerateLastPrompt() {
    const lastPrompt = get().lastPrompt;

    const job = get().aiJob;
    if (!lastPrompt || get().isGenerating || (job && (job.status === 'running' || job.status === 'cancelling'))) {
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
    const pendingBeforeLoad = get().pendingEdit;
    const previousProject = get().currentProject;
    const previousFingerprint = previousProject
      ? fingerprintProject(normalizeProjectClips(previousProject) ?? previousProject)
      : '';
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
    const pendingAfterLoad = get().pendingEdit ?? pendingBeforeLoad;
    if (pendingAfterLoad && normalizedProject) {
      const nextFingerprint = fingerprintProject(normalizedProject);
      if (
        nextFingerprint !== previousFingerprint
        && shouldMarkProposalStale(
          get().committingAiEdit,
          pendingAfterLoad,
          nextFingerprint
        )
      ) {
        set({
          pendingEdit: {
            ...pendingAfterLoad,
            status: 'stale',
            commitFailure: 'The project changed.'
          }
        });
      }
    }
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
    
    if (!(options?.skipHistory ?? false)) {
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

    const pendingEdit = get().pendingEdit;
    if (shouldMarkProposalStale(get().committingAiEdit, pendingEdit, fingerprintProject(nextProject))) {
      set({
        pendingEdit: {
          ...pendingEdit!,
          status: 'stale',
          commitFailure: 'The project changed.'
        }
      });
    }

    return true;
  },
  async addTrack(request = 'other') {
    const config: AddTrackRequest = typeof request === 'string' ? { type: request } : request;
    const entitlement = get().entitlement;
    const maxTracks = trackCapFor(entitlement?.planId, entitlement?.maxTracks);
    const currentCount = get().currentProject?.tracks.length ?? 0;
    if (typeof maxTracks === 'number' && currentCount >= maxTracks) {
      set({
        statusLine: `This plan includes ${maxTracks} tracks. Upgrade for more.`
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
      const after = projectHistory.execute(cmd, blueprint);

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
