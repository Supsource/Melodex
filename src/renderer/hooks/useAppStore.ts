import { create } from 'zustand';
import { validateActions } from '../../musicEngine/actionValidator';

import { defaultInstrumentForTrackType } from '@common/audio';
import { syncClipFields } from '@common/clips';
import { hasPlayableContent } from '@common/playback';
import { getPrimaryClipsUnmerged, getProjectLength, normalizeClip } from '@common/project';
import { TRACK_COLORS } from '@common/trackColors';
import { cleanupProjectTracks, syncProjectTracks } from '@common/tracks';
import type {
  AddTrackRequest,
  AIResponse,
  AppInfo,
  ArrangementSection,
  AudioPlaybackState,
  ChatMessage,
  ExportProjectResult,
  GenerationStage,
  MenuAction,
  MidiClip,
  MusicAction,
  MusicProject,
  Track,
  TrackType
} from '@common/types';
import { getDesktopApi, hasElectronBridge } from '@/lib/ipc';
import { audioEngine } from '@/services/audioEngine';
import { copilotCapabilityHint, routeUserCommand } from '../../services/aiCommandRouter';
import { runLocalAiCommand } from '../../services/aiLocalCommandRunner';
import { createProject, executeAIPlan } from '../../services/aiPlan';
import { summarizeProjectDelta } from '../../services/projectDiffSummary';
import { projectHistory, type ProjectHistoryEntry } from '../../services/projectHistory';
import { useAudioImportStore } from '@/features/audioImport/useAudioImport';
import { generateWaveformData } from '@/lib/utils';
import { useTimelineStore } from '@/hooks/useTimelineStore';

function stripTrackMixerFields(track: Track): Omit<Track, 'volume' | 'pan' | 'muted' | 'solo' | 'color'> {
  const { volume: _v, pan: _p, muted: _m, solo: _s, color: _c, ...rest } = track;
  return rest;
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

interface SaveOptions {
  silent?: boolean;
}

interface UpdateProjectOptions {
  historyLabel?: string;
  skipHistory?: boolean;
  statusLine?: string;
  /** When true, do not overwrite the header status line (use toast for user feedback). */
  preserveStatusLine?: boolean;
}

interface AppState {
  appInfo: AppInfo | null;
  audioState: AudioPlaybackState;
  canRedo: boolean;
  canUndo: boolean;
  currentProject: MusicProject | null;
  draft: string;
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
  messages: ChatMessage[];
  statusLine: string;
  waveformCache: Record<string, number[]>;
  initializeApp: () => Promise<void>;
  runProjectAction: (action: MenuAction) => Promise<void>;
  sendChatMessage: () => Promise<void>;
  sendMutationPrompt: (prompt: string) => Promise<void>;
  regenerateLastPrompt: () => Promise<void>;
  setDraft: (value: string) => void;
  setStatusLine: (value: string) => void;
  setCurrentProject: (project: MusicProject | null) => Promise<void>;
  updateProject: (updater: (project: MusicProject) => MusicProject, options?: UpdateProjectOptions) => Promise<boolean>;
  addTrack: (request?: TrackType | AddTrackRequest) => Promise<void>;
  removeTrack: (trackId: string) => Promise<void>;
  moveTrack: (trackId: string, direction: 'up' | 'down') => Promise<void>;
  updateTrack: (trackId: string, updater: (track: Track) => Track) => Promise<void>;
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
  subscribeToMenu: () => () => void;
  getWaveformForTrack: (trackId: string) => number[] | undefined;
}

const DEFAULT_TRACK_COLORS = TRACK_COLORS;

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'assistant-welcome',
    role: 'assistant',
    content:
      'Welcome to Melodex Studio\nDescribe the music you want to create...\n\nThe prompt loop can now turn ideas into structured actions, generated clips, and playable audio.',
    createdAt: new Date().toISOString()
  }
];

let hasAudioSubscription = false;
let hasExportProgressSubscription = false;
let hasHistorySubscription = false;
let lastAudioNotice: string | null = null;

function createMessage(role: ChatMessage['role'], content: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
    createdAt: new Date().toISOString()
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

  if (typeof parameters.trackName === 'string' && parameters.trackName.trim().length > 0) {
    return parameters.trackName.trim();
  }

  if (typeof parameters.trackType === 'string' && parameters.trackType.trim().length > 0) {
    return humanizeLabel(parameters.trackType);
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
    default:
      return `Applied ${action.type}.`;
  }
}

function buildFallbackExplanation(actions: MusicAction[]): string {
  const lead = actions[0];

  if (!lead) {
    return 'I updated the arrangement to match your prompt.';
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
  const names: Record<TrackType, string> = {
    drums: 'Drums',
    kick: 'Kick',
    snare: 'Snare',
    hihat: 'Hi-Hat',
    clap: 'Clap',
    percussion: 'Percussion',
    bass: 'Bass',
    sub_bass: 'Sub Bass',
    synth_bass: 'Synth Bass',
    piano: 'Piano',
    electric_piano: 'Electric Piano',
    organ: 'Organ',
    pads: 'Pads',
    ambient_pad: 'Ambient Pad',
    choir_pad: 'Choir Pad',
    lead: 'Lead',
    synth_lead: 'Synth Lead',
    pluck: 'Pluck',
    guitar: 'Guitar',
    acoustic_guitar: 'Acoustic Guitar',
    electric_guitar: 'Electric Guitar',
    synth: 'Synth',
    strings: 'Strings',
    violin: 'Violin',
    cello: 'Cello',
    ambient: 'Ambient',
    vocals: 'Vocals',
    fx: 'FX',
    riser: 'Riser',
    impact: 'Impact',
    noise: 'Noise',
    other: 'Track',
    audio: 'Audio',
    bansuri: 'Bansuri',
    flute: 'Flute',
    sitar: 'Sitar'
  };

  return {
    id: crypto.randomUUID(),
    name: config.name?.trim() || names[type],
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
  };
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
      }), track.id, project)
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
      clips: track.midiData?.clips.length ?? 0,
      notes: track.midiData?.clips.reduce((total, clip) => total + clip.notes.length, 0) ?? 0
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

async function executePrompt(prompt: string): Promise<void> {
  const api = getDesktopApi();
  const nextMessages = [...useAppStore.getState().messages, createMessage('user', prompt)];
  let snapshotForUndo: MusicProject | null = null;

  useAppStore.setState({
    draft: '',
    messages: nextMessages,
    isGenerating: true,
    generationStage: 'interpreting',
    statusLine: 'Interpreting prompt...'
  });

  try {
    let project = await ensureProject();

    if (!useAppStore.getState().currentProject) {
      await useAppStore.getState().setCurrentProject(project);
      projectHistory.reset(project, 'New project');
    }

    const snapshot = useAppStore.getState().currentProject;
    if (!snapshot) {
      throw new Error('No project state after ensureProject.');
    }
    snapshotForUndo = snapshot;

    const route = routeUserCommand(prompt, snapshot);

    if (route.kind === 'unknown') {
      useTimelineStore.getState().clearAiHighlight();
      useAppStore.setState({
        messages: [...nextMessages, createMessage('assistant', copilotCapabilityHint())],
        generationStage: 'ready',
        statusLine: 'Try one of the suggested commands, or describe a full song to create.'
      });
      return;
    }

    if (route.kind !== 'delegate_llm') {
      projectHistory.pushState(snapshot);
      useTimelineStore.getState().beginAiHighlight();
      useAppStore.setState({
        generationStage: 'applying',
        statusLine: 'Applying command...'
      });
      try {
        const result = await runLocalAiCommand(route, snapshot, prompt);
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

        await useAppStore.getState().setCurrentProject(result.project);
        projectHistory.replaceCurrent(result.project, createHistoryLabelFromPrompt(prompt));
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
        projectHistory.discardLastUndoPointIfUnchanged();
        useTimelineStore.getState().clearAiHighlight();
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
              content: copilotCapabilityHint(),
              createdAt: new Date().toISOString(),
              copilotError
            }
          ],
          statusLine: msg
        });
        return;
      }
    }

    projectHistory.pushState(snapshot);

    const interpretation = await api.ai.interpretPrompt(prompt, project);

    if (!interpretation.success || interpretation.data === null) {
      projectHistory.discardLastUndoPointIfUnchanged();
      throw new Error(interpretation.error ?? interpretation.message);
    }

    useAppStore.setState({
      generationStage: 'applying',
      lastAIResponse: interpretation.data,
      lastPrompt: prompt,
      statusLine: 'Applying AI composition plan...'
    });

    const isEmptyProject = !project.tracks || project.tracks.length === 0;
    const validated = validateActions(interpretation.data.actions, project, prompt);
    const createSongAction = interpretation.data.actions.find((action) => action.type === 'create_song');

    console.log('[TRACE:useAppStore] interpretation.data.actions:');
    for (const action of interpretation.data.actions) {
      console.log('  action.type:', action.type);
      if (action.type === 'create_song') {
        console.log('    parameters.tracks:', JSON.stringify(action.parameters.tracks));
        console.log('    instrumentMode:', action.instrumentMode);
        console.log('    allowedInstruments:', action.allowedInstruments);
      }
    }

    if (
      isEmptyProject &&
      createSongAction &&
      !validated.actions.find((action) => action.type === 'create_song')
    ) {
      validated.actions.unshift(createSongAction);
    }

    const rejectionNote = validated.rejectedTypes.length > 0
      ? `\n\n(Blocked ${validated.rejectedTypes.join(', ')} to preserve existing project structure)`
      : '';
    const validatedCreateSongAction = validated.actions.find((action) => action.type === 'create_song');

    if (validatedCreateSongAction) {
      console.log('[TRACE:useAppStore] validatedCreateSongAction.parameters.tracks:', JSON.stringify(validatedCreateSongAction.parameters.tracks));
      useTimelineStore.getState().beginAiHighlight();
      useAppStore.setState({
        generationStage: 'applying',
        statusLine: 'Creating project from AI song plan...'
      });

      const createdProject = createProject(validatedCreateSongAction.parameters, project);
      console.log('[AI Pipeline] createProject called', createdProject);
      console.log('[AI Pipeline] createProject track count:', createdProject.tracks.length);
      await useAppStore.getState().setCurrentProject(createdProject);
      projectHistory.replaceCurrent(createdProject, 'AI song project');
      project = createdProject;
    } else {
      useTimelineStore.getState().beginAiHighlight();
    }

    const execution = executeAIPlan(project, validated.actions, {
      historyLabel: createHistoryLabelFromPrompt(prompt),
      userPrompt: prompt
    });
    const nextProject = execution.project;
    console.log('[AppStore] executeAIPlan result:');
    console.log('  PROJECT AFTER AI:', nextProject.name);
    console.log('  TRACK COUNT:', nextProject?.tracks?.length ?? 0);
    for (const track of (nextProject?.tracks ?? [])) {
      console.log(`    - ${track.name} (${track.type})`);
    }
    projectHistory.replaceCurrent(nextProject, createHistoryLabelFromPrompt(prompt));

    useAppStore.setState({
      generationStage: 'generating',
      statusLine: 'Generating MIDI arrangement...'
    });

    project = nextProject;

    useAppStore.setState({
      generationStage: 'loading_audio',
      statusLine: 'Loading instruments and audio preview...'
    });

    await useAppStore.getState().setCurrentProject(project);
    useTimelineStore.getState().endAiHighlight();

    const finalizedResponse = finalizeAIResponse(interpretation.data, project, rejectionNote);
    const diffLines = summarizeProjectDelta(snapshot, project);
    pushAssistantMessage(finalizedResponse, diffLines);

    useAppStore.setState({
      isDirty: true,
      generationStage: 'ready',
      lastAIResponse: finalizedResponse,
      statusLine: 'Playback ready. AI arrangement committed.'
    });
  } catch (error) {
    useTimelineStore.getState().clearAiHighlight();
    const cur = useAppStore.getState().currentProject;
    if (
      snapshotForUndo !== null &&
      cur !== null &&
      JSON.stringify(snapshotForUndo) === JSON.stringify(cur)
    ) {
      projectHistory.discardLastUndoPointIfUnchanged();
    }

    const errMsg = error instanceof Error ? error.message : 'Unknown error.';
    const friendly = `${errMsg}\n\n${copilotCapabilityHint()}`;

    useAppStore.setState({
      generationStage: 'error',
      messages: [...nextMessages, createMessage('assistant', friendly)],
      statusLine: errMsg
    });
  } finally {
    useAppStore.setState({ isGenerating: false });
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
  messages: INITIAL_MESSAGES,
  statusLine: 'Ready for the first prompt.',
  waveformCache: {},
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

    try {
      const info = await getDesktopApi().app.getInfo();
      set({
        appInfo: info,
        statusLine: hasElectronBridge()
          ? 'Electron bridge connected.'
          : 'Browser fallback mode.'
      });
    } finally {
      set({ isInitializing: false });
    }
  },
  async runProjectAction(action) {
    if (action === 'edit:undo') {
      await get().undo();
      return;
    }

    if (action === 'edit:redo') {
      await get().redo();
      return;
    }

    const api = getDesktopApi();
    const currentProject = get().currentProject;

    set({
      lastAction: action,
      ...(action === 'project:open' ? { isLoading: true } : {}),
      ...(action === 'project:save' ? { isSaving: true } : {}),
      ...(action === 'project:export' ? { isExporting: true } : {}),
      statusLine: `Running ${action.replace('project:', '').replace('-', ' ')}...`
    });

    try {
      if (action === 'project:export') {
        const result = await api.project.exportProject(currentProject as MusicProject);

        if (result.success) {
          set({
            statusLine: result.message
          });

          if (result.data !== null) {
            const exportResult: ExportProjectResult = result.data;

            set((state) => ({
              messages: [
                ...state.messages,
                createMessage(
                  'assistant',
                  `Export complete.\n\n${exportResult.files.map((filePath) => `- ${filePath}`).join('\n')}`
                )
              ]
            }));
          }
        } else {
          set({
            statusLine: result.message
          });
        }

        return;
      }

      if (action === 'audio:import') {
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

        return;
      }

      const result = action === 'project:new'
        ? await api.project.newProject()
        : action === 'project:open'
          ? await api.project.openProject()
          : await api.project.saveProject(currentProject as MusicProject);

      if (result.success && result.data !== null) {
        await get().setCurrentProject(result.data);
        set({
          isDirty: false,
          statusLine: result.message
        });

        if (action === 'project:new') {
          projectHistory.reset(result.data, 'New project');
        }

        if (action === 'project:open') {
          projectHistory.reset(result.data, `Opened ${result.data.name}`);
        }

        if (action === 'project:save') {
          projectHistory.replaceCurrent(
            result.data,
            projectHistory.getState().current?.label ?? `Saved ${result.data.name}`
          );
        }
      } else {
        set({
          statusLine: result.message
        });
      }

      if (action === 'project:new' && result.success && result.data !== null) {
        set({
          messages: [
            ...INITIAL_MESSAGES,
            createMessage(
              'assistant',
              `Fresh canvas ready. ${result.data.tracks.length} tracks are loaded at ${result.data.bpm} BPM in ${result.data.key}. Prompt the copilot to generate the first arrangement or add a track manually.`
            )
          ],
          draft: ''
        });
      }
    } catch (error) {
      set({
        statusLine: error instanceof Error ? error.message : 'Unexpected desktop bridge error.'
      });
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

    await executePrompt(lastPrompt);
  },
  setDraft(value) {
    set({ draft: value });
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
    set({
      currentProject: structuredClone(normalizedProject) as MusicProject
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
    const updatedProject = normalizeProjectClips(nextDraft) ?? nextDraft;
    const projectChanged = JSON.stringify(updatedProject) !== JSON.stringify(baseProject);

    if (!projectChanged) {
      return false;
    }

    const nextProject = {
      ...updatedProject,
      updatedAt: new Date().toISOString()
    };

    if (!(options?.skipHistory ?? false)) {
      projectHistory.pushState(project);
      projectHistory.replaceCurrent(nextProject, options?.historyLabel ?? 'Project updated');
    }

    set({
      currentProject: nextProject,
      isDirty: true,
      ...(options?.preserveStatusLine
        ? {}
        : { statusLine: options?.statusLine ?? 'Project updated.' })
    });

    const audioReady =
      get().audioState.isReady && get().audioState.lastLoadedProjectId === nextProject.id;
    const mixerOnly = audioReady && isMixerOnlyProjectChange(baseProject, nextProject);

    if (mixerOnly) {
      audioEngine.syncTrackMixerFromProject(nextProject);
    } else {
      await reloadAudio(nextProject);
    }
    return true;
  },
  async addTrack(request = 'other') {
    const config: AddTrackRequest = typeof request === 'string' ? { type: request } : request;
    const type = config.type ?? 'other';
    const nextTrack = createTrack(config);

    if (!get().currentProject) {
      const project = createProject({ name: 'Untitled Project' });
      const nextProject = {
        ...project,
        tracks: [nextTrack]
      };

      set({
        currentProject: nextProject,
        isDirty: true,
        statusLine: `Added ${nextTrack.name}.`
      });
      projectHistory.replaceCurrent(nextProject, `Added ${nextTrack.name}`);
      await reloadAudio(nextProject);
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
    const trackName = get().currentProject?.tracks.find((track) => track.id === trackId)?.name ?? 'track';

    await get().updateProject((project) => ({
      ...project,
      tracks: project.tracks.filter((track) => track.id !== trackId)
    }), {
      historyLabel: `Removed ${trackName}`,
      statusLine: `Removed ${trackName}.`
    });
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
        audioEngine.pause();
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
      if (!get().audioState.isReady) {
        await reloadAudio(project);
      }
      if (!get().audioState.isPlaying && audioEngine.canResumeClipPreview(clip.id)) {
        set({ statusLine: 'Resuming clip preview...' });
        await audioEngine.resumeContext();
        await audioEngine.resumeClipPreview();
        set({ statusLine: 'Clip preview playing.' });
        return;
      }
      if (get().audioState.isPlaying && audioEngine.isClipPreviewFor(clip.id)) {
        audioEngine.pause();
        set({ statusLine: 'Clip preview paused.' });
        return;
      }
      if (get().audioState.isPlaying) {
        audioEngine.pause();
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
  stopPlayback() {
    audioEngine.stop();
    set({ statusLine: 'Playback stopped.' });
  },
  seekPlayback(bar) {
    audioEngine.seek(bar);
  },
  async undo() {
    const previousProject = projectHistory.undo();

    if (!previousProject) {
      set({ statusLine: 'Nothing to undo.' });
      return;
    }

    await get().setCurrentProject(previousProject);
    set({
      isDirty: true,
      statusLine: `Undid change. ${projectHistory.getState().current?.label ?? 'Previous state restored.'}`
    });
  },
  async redo() {
    const nextProject = projectHistory.redo();

    if (!nextProject) {
      set({ statusLine: 'Nothing to redo.' });
      return;
    }

    await get().setCurrentProject(nextProject);
    set({
      isDirty: true,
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

      void get().runProjectAction(action);
    });
  },
  getWaveformForTrack(trackId) {
    return get().waveformCache[trackId];
  }
}));
