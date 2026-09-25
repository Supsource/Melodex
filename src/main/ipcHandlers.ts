import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import Store from 'electron-store';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFile, mkdir, readFile, unlink } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';

import { hasPlayableContent } from '../common/playback';
import {
  IPC_CHANNELS,
  type AIResponse,
  type AudioImportResult,
  type AutosaveRecoveryCandidate,
  type CopilotApiMessage,
  type ExportProjectOptions,
  type ExportProjectResult,
  type IpcResult,
  type MissingAssetRef,
  type MidiCopilotPredictPayload,
  type MidiCopilotSettings,
  type ProjectFoundationGenerateRequest,
  type ProjectFoundationGenerateResult,
  type GenerateInstrumentRequest,
  type GenerateInstrumentResult,
  type InstrumentGenerationProgress,
  type MusicProject,
  type ProjectMeta,
  type WebSearchResponse,
  type ZipHistoryEntry,
  type AuthPublicSession,
  type EntitlementSnapshot,
  type CreditBalance,
  type ControlPlaneResult,
  type GenerationJobStart,
  type LibrarySample,
  type PluginLoadResult,
  type PluginSlot
} from '../common/types';
import { createTansenProvider } from '../services/tansen/createTansenProvider';
import { InstrumentGenerationService } from './services/instrumentGenerationService';
import { MireloAudioToMidiService } from './services/mireloAudioToMidiService';
import { emptyTansenMetrics, type TansenProvider } from '../services/tansen/TansenProvider';
import { beginDesktopLogin, clearToken, getPublicSession, melodexApiBaseUrl } from './services/authManager';
import { startDesktopAuthCallbackWait } from './services/desktopAuthWait';
import {
  beginGenerationJob,
  completeGenerationJob,
  failGenerationJob,
  fetchCreditBalance,
  upsertLocalProjectMetadata
} from './services/controlPlaneClient';
import {
  clearEntitlementCache,
  fetchEntitlements,
  getEntitlements
} from './services/entitlementsManager';
import { pickAndRegisterSampleFolder, scanLibrarySamples } from './services/libraryService';
import {
  cancelMidiContentDownload,
  downloadAndInstallMidiCore,
  fetchMidiCoreLatest,
  getInstalledMidiClip,
  getMidiContentStatus,
  searchInstalledMidiClips
} from './services/midiContentService';
import {
  getPluginState,
  loadPlugin,
  openPluginEditor,
  scanPlugins,
  setPluginParam,
  unloadPlugin
} from './services/pluginHostService';
import * as mm from 'music-metadata';
import { interpretPrompt } from '../services/aiInterpreter';
import { isAbortError } from '../services/aiJob';
import { cancelMainAiJob, endMainAiJob, signalForAiJob } from './services/aiRequestAbort';
import { attachLlmComposerToCreateSong, parseComposerDirective } from '../core-music/composer/composeScore';
import { airouterProviderStatus, isAirouterConfigured, modelForProvider } from '../ai/airouter/config';
import { planMusicalEdit } from '../ai/planner/registry';
import { buildPlannerRequest } from '../ai/planner/userPayload';
import { buildEditContext } from '../music-ops/context';
import { extractConstraintsFromPrompt } from '../music-ops/constraints';
import { mergeProposalConstraints } from '../music-ops/pipeline';
import type { MusicalEditProposal } from '../music-ops/types';
import { COPILOT_DEFAULT_MODEL, runCopilotRound } from '../services/aiCopilotAirouter';
import { exportProject as runExportProject } from '../services/exportService';
import { resolveUnpackagedFfmpegBinary } from '../services/exportFfmpeg';
import {
  coerceExportOptionsForCapabilities,
  desktopReleaseFeatures,
  PACKAGED_CLOUD_AI_SIGN_IN,
  PACKAGED_PLUGINS_UNAVAILABLE,
  PACKAGED_REMIX_UNAVAILABLE,
  PACKAGED_TANSEN_UNAVAILABLE
} from '../common/desktopRelease';
import { runMidiCopilotPredictTs } from './services/midiCopilotPredict';
import { exportProjectMidi } from '../services/midiExportService';
import {
  addRecentProject,
  attachThumbnailToRecent,
  loadRecentProjects,
  RecentProjectOpenError,
  removeRecentProject,
  resolveRecentProjectPath,
  saveThumbnailBuffer
} from './recentProjects';
import {
  autosavePathForProject,
  createAndSaveNewProject,
  ensureMusicprojPath,
  musicprojStem,
  loadProject,
  readHistorySnapshot,
  relinkAudioAsset,
  saveProject,
  listZipHistory,
  writeAutosaveCopy
} from '../services/projectService';
import { runRemixPipeline } from './remixPipeline';
import {
  applyPreferencesPatch,
  mergeUserPreferences,
  sanitizePreferencesPatch,
  type UserPreferences
} from '../common/userPreferences';

const DEFAULT_MIDI_COPILOT: MidiCopilotSettings = {
  enabled: true,
  aggressiveness: 'balanced'
};

type BraveWebHit = {
  title: string;
  url: string;
  snippet: string;
};

type WebSearchDiskCacheEntry = {
  results: BraveWebHit[];
  ts: number;
};

type MelodexSettingsSchema = {
  features: {
    midiCopilot: MidiCopilotSettings;
  };
  apiKeys?: {
    braveSearch?: string;
  };
  webSearchQueryCache?: Record<string, WebSearchDiskCacheEntry>;
  preferences?: UserPreferences;
  export?: {
    lastExportDirectory: string | null;
  };
};

let melodexSettingsStore: Store<MelodexSettingsSchema> | null = null;

function getMelodexSettingsStore(): Store<MelodexSettingsSchema> {
  if (!melodexSettingsStore) {
    melodexSettingsStore = new Store<MelodexSettingsSchema>({
      name: 'melodex-studio',
      defaults: {
        features: {
          midiCopilot: { ...DEFAULT_MIDI_COPILOT }
        },
        preferences: mergeUserPreferences(undefined),
        export: { lastExportDirectory: null }
      }
    });
  }
  return melodexSettingsStore;
}

async function handleWebSearch(rawQuery: string): Promise<WebSearchResponse> {
  const store = getMelodexSettingsStore();
  const trimmed = typeof rawQuery === 'string' ? rawQuery.trim() : '';
  if (!trimmed.length) {
    return { results: [], error: 'Empty search query.' };
  }

  const apiKeys = store.get('apiKeys');
  const apiKey = typeof apiKeys?.braveSearch === 'string' ? apiKeys.braveSearch.trim() : '';
  if (!apiKey) {
    return { results: [], error: 'No Brave Search API key configured' };
  }

  const cacheKey = `search:${Buffer.from(trimmed, 'utf8').toString('base64')}`;
  const cacheBag = store.get('webSearchQueryCache') ?? {};
  const cached = cacheBag[cacheKey];
  if (cached && Date.now() - cached.ts < 86_400_000) {
    return { results: cached.results };
  }

  try {
    const res = await fetch(
      `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(trimmed)}&count=5`,
      {
        headers: { Accept: 'application/json', 'X-Subscription-Token': apiKey }
      }
    );
    const rawText = await res.text();
    let data: { web?: { results?: Record<string, unknown>[] }; message?: string } = {};

    try {
      data = JSON.parse(rawText) as typeof data;
    } catch {
      return {
        results: [],
        error: res.ok ? 'Invalid JSON from Brave Search.' : `HTTP ${res.status}: ${rawText.slice(0, 220)}`
      };
    }

    if (!res.ok) {
      return {
        results: [],
        error:
          typeof data.message === 'string'
            ? data.message
            : `Brave Search error HTTP ${res.status}: ${rawText.slice(0, 220)}`
      };
    }

    const hits = Array.isArray(data.web?.results) ? data.web!.results : [];
    const results: BraveWebHit[] = hits.map((r) => ({
      title: typeof r.title === 'string' ? r.title : 'Untitled',
      url: typeof r.url === 'string' ? r.url : '',
      snippet: typeof r.description === 'string' ? r.description : ''
    }));

    store.set('webSearchQueryCache', {
      ...cacheBag,
      [cacheKey]: { results, ts: Date.now() }
    });

    return { results };
  } catch (error) {
    return {
      results: [],
      error: error instanceof Error ? error.message : 'Brave Search request failed'
    };
  }
}

function packagedReleaseFeatures() {
  return desktopReleaseFeatures({
    packaged: app.isPackaged,
    ffmpegAvailable: !app.isPackaged && Boolean(resolveUnpackagedFfmpegBinary())
  });
}

/** @deprecated Use resolvePfmCheckpointPath from producerBrainResolve — re-export for callers. */
export { resolvePfmCheckpointPath } from '../services/producerBrainResolve';

/** Created on first generate, after electron/main.ts dotenv.config() (unpackaged cwd/.env). */
let tansenProvider: TansenProvider | null = null;

function getTansenProvider(): TansenProvider {
  if (!tansenProvider) {
    tansenProvider = createTansenProvider();
  }
  return tansenProvider;
}

function runProjectFoundationGenerate(
  request: ProjectFoundationGenerateRequest,
  signal?: AbortSignal
): Promise<ProjectFoundationGenerateResult> {
  if (app.isPackaged) {
    return Promise.resolve({
      ok: false,
      error: PACKAGED_TANSEN_UNAVAILABLE,
      metrics: emptyTansenMetrics()
    });
  }
  return getTansenProvider().generate(request, signal);
}

let currentProject: MusicProject | null = null;

const MISSING_AUDIO_META = '_missingAudioAssets';

function emitMissingAssetsIfAny(browserWindow: BrowserWindow, project: MusicProject | null): void {
  if (!project) {
    return;
  }

  const raw = project.metadata[MISSING_AUDIO_META];

  if (Array.isArray(raw) && raw.length > 0) {
    browserWindow.webContents.send(IPC_CHANNELS.projectAssetsMissing, raw as unknown as MissingAssetRef[]);
  }
}

function ok<T>(data: T, message: string): IpcResult<T> {
  return {
    success: true,
    data,
    message
  };
}

function cancelled<T>(data: T, message: string): IpcResult<T> {
  return {
    success: false,
    data,
    message,
    cancelled: true
  };
}

function failure<T>(data: T, error: unknown, message: string): IpcResult<T> {
  return {
    success: false,
    data,
    message,
    error: error instanceof Error ? error.message : 'Unknown error'
  };
}

function recentMetaFromProject(project: MusicProject): ProjectMeta {
  return {
    id: project.id,
    name: project.name,
    bpm: project.bpm,
    key: project.key,
    durationBars: project.durationBars ?? 16,
    lastOpenedAt: new Date().toISOString(),
    filePath: project.filePath
  };
}

async function handleNewProject(browserWindow: BrowserWindow): Promise<IpcResult<MusicProject | null>> {
  try {
    const prefs = mergeUserPreferences(getMelodexSettingsStore().get('preferences'));
    const result = await dialog.showSaveDialog(browserWindow, {
      title: 'New Project',
      defaultPath: join(app.getPath('documents'), 'Untitled Project.musicproj'),
      filters: [
        {
          name: 'Melodex Studio Project',
          extensions: ['musicproj']
        }
      ]
    });
    if (result.canceled || !result.filePath) {
      return cancelled(null, 'New project was cancelled.');
    }
    const targetPath = ensureMusicprojPath(result.filePath);
    if (!musicprojStem(targetPath)) {
      return failure(null, null, 'Project name cannot be empty.');
    }
    currentProject = await createAndSaveNewProject(targetPath, {
      bpm: prefs.newProject.bpm,
      key: prefs.newProject.key,
      timeSignature: prefs.newProject.timeSignature
    });
    await addRecentProject(recentMetaFromProject(currentProject));
    return ok(currentProject, 'Ready.');
  } catch (error) {
    return failure(null, error, 'Unable to create a new project.');
  }
}

async function handleOpenProject(browserWindow: BrowserWindow): Promise<IpcResult<MusicProject | null>> {
  try {
    const result = await dialog.showOpenDialog(browserWindow, {
      title: 'Open Project',
      filters: [
        {
          name: 'Melodex Studio Project',
          extensions: ['musicproj']
        }
      ],
      properties: ['openFile']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(currentProject, 'Open project was cancelled.');
    }

    const [selectedPath] = result.filePaths;

    if (!selectedPath) {
      return cancelled(currentProject, 'Open project was cancelled.');
    }

    currentProject = await loadProject(selectedPath);

    if (currentProject) {
      await addRecentProject(recentMetaFromProject(currentProject));
    }

    emitMissingAssetsIfAny(browserWindow, currentProject);

    return ok(currentProject, `Opened ${currentProject?.name ?? 'project'}.`);
  } catch (error) {
    return failure(currentProject, error, 'Unable to open the selected project.');
  }
}

async function handleOpenProjectPath(
  browserWindow: BrowserWindow,
  filePath: string
): Promise<IpcResult<MusicProject | null>> {
  if (!filePath) {
    return cancelled(currentProject, 'No file path provided.');
  }

  if (!existsSync(filePath)) {
    return failure(null, null, 'Project file not found.');
  }

  try {
    currentProject = await loadProject(filePath);

    if (!currentProject) {
      return cancelled(currentProject, 'Unable to load project from path.');
    }

    await addRecentProject(recentMetaFromProject(currentProject));

    emitMissingAssetsIfAny(browserWindow, currentProject);

    return ok(currentProject, `Opened ${currentProject.name}.`);
  } catch (error) {
    return failure(currentProject, error, 'Unable to open the project from path.');
  }
}

async function resolveSavePath(
  browserWindow: BrowserWindow,
  project: MusicProject
): Promise<string | null> {
  if (project.filePath) {
    return project.filePath;
  }

  const defaultName = `${project.name || 'untitled-project'}.musicproj`;
  const result = await dialog.showSaveDialog(browserWindow, {
    title: 'Save Project',
    defaultPath: join(app.getPath('documents'), defaultName),
    filters: [
      {
        name: 'Melodex Studio Project',
        extensions: ['musicproj']
      }
    ]
  });

  return result.canceled ? null : result.filePath ?? null;
}

async function handleSaveProject(
  browserWindow: BrowserWindow,
  project: MusicProject | null
): Promise<IpcResult<MusicProject | null>> {
  const projectToSave = project ?? currentProject;

  if (!projectToSave) {
    return cancelled(null, 'There is no project to save yet.');
  }

  try {
    const targetPath = await resolveSavePath(browserWindow, projectToSave);

    if (!targetPath) {
      return cancelled(projectToSave, 'Save project was cancelled.');
    }

    const fileName = basename(targetPath, '.musicproj');
    const projectWithName = { ...projectToSave, name: fileName, filePath: targetPath };
    await saveProject(projectWithName, targetPath, { appendHistorySnapshot: true });
    const tildePath = autosavePathForProject(targetPath);

    if (existsSync(tildePath)) {
      await unlink(tildePath);
    }

    currentProject = await loadProject(targetPath);

    emitMissingAssetsIfAny(browserWindow, currentProject);

    void upsertLocalProjectMetadata({
      localProjectId: currentProject.id,
      name: currentProject.name,
      bpm: currentProject.bpm,
      key: currentProject.key
    });

    await addRecentProject(recentMetaFromProject(currentProject));

    return ok(currentProject, `Saved ${currentProject.name}.`);
  } catch (error) {
    return failure(projectToSave, error, 'Unable to save the current project.');
  }
}

function rememberExportDirectoryIfEnabled(directory: string): void {
  const store = getMelodexSettingsStore();
  const prefs = mergeUserPreferences(store.get('preferences'));
  if (!prefs.rememberLastExportLocation) {
    return;
  }
  const trimmed = directory.trim();
  if (!trimmed) {
    return;
  }
  store.set('export', { lastExportDirectory: trimmed });
}

async function handleExportStems(
  browserWindow: BrowserWindow,
  project: MusicProject | null,
  options?: Partial<ExportProjectOptions>
): Promise<IpcResult<ExportProjectResult | null>> {
  const projectToExport = project ?? currentProject;

  if (!projectToExport) {
    return cancelled(null, 'Create or open a project before exporting stems.');
  }

  if (!hasPlayableContent(projectToExport)) {
    return cancelled(null, 'There is no playable audio content to export yet.');
  }

  try {
    const defaultDirectory = projectToExport.filePath
      ? dirname(projectToExport.filePath)
      : app.getPath('music');

    let directory = typeof options?.directory === 'string' ? options.directory.trim() : '';

    if (!directory) {
      const result = await dialog.showOpenDialog(browserWindow, {
        title: 'Export audio',
        defaultPath: defaultDirectory,
        properties: ['openDirectory', 'createDirectory']
      });

      if (result.canceled || result.filePaths.length === 0) {
        return cancelled(null, 'Export was cancelled.');
      }

      directory = result.filePaths[0]!;
    }

    // Per-track progress is emitted from `src/export/main.ts` and relayed by `exportService`
    // on `export:progress` and `export:stem-track-progress`.
    const exportOptions: ExportProjectOptions = coerceExportOptionsForCapabilities(
      {
        directory,
        stems: options?.stems ?? true,
        master: options?.master ?? true,
        stemFormat: options?.stemFormat ?? 'wav24',
        masterFormat: options?.masterFormat ?? 'wav',
        ...(options?.selectedTrackIds?.length ? { selectedTrackIds: options.selectedTrackIds } : {}),
        ...(options && 'masterTargetLufs' in options ? { masterTargetLufs: options.masterTargetLufs } : {})
      },
      packagedReleaseFeatures().ffmpegExport
    );

    const exportResult = await runExportProject(projectToExport, exportOptions, browserWindow);
    rememberExportDirectoryIfEnabled(directory);

    return ok(exportResult, `Exported ${exportResult.files.length} audio files to ${directory}.`);
  } catch (error) {
    return failure(null, error, 'Unable to prepare stem export.');
  }
}

async function handleCopilotRound(
  event: IpcMainInvokeEvent,
  project: MusicProject | null,
  messages: CopilotApiMessage[] | undefined,
  jobId?: string | null
): Promise<
  IpcResult<{
    stopReason: string | null;
    content: CopilotApiMessage;
    assistantText: string;
    toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }>;
    model: string;
  } | null>
> {
  const target = project ?? currentProject;

  if (!target) {
    return cancelled(null, 'Create or open a project before using Copilot.');
  }

  if (!Array.isArray(messages)) {
    return failure(null, new Error('invalid messages'), 'Copilot messages missing.');
  }

  if (app.isPackaged && !isAirouterConfigured()) {
    return failure(null, new Error('auth_required'), PACKAGED_CLOUD_AI_SIGN_IN);
  }

  const signal = typeof jobId === 'string' && jobId.length > 0 ? signalForAiJob(jobId) : undefined;
  if (signal?.aborted) {
    return cancelled(null, 'Cancelled.');
  }

  try {
    const wc = event.sender;
    const prefs = mergeUserPreferences(getMelodexSettingsStore().get('preferences'));
    const round = await runCopilotRound({
      project: target,
      messages,
      provider: prefs.plannerProvider,
      model: prefs.plannerModel,
      ...(signal ? { signal } : {}),
      onStream: (chunk) => {
        wc.send(IPC_CHANNELS.aiCopilotStream, chunk);
      }
    });
    if (signal?.aborted) {
      return cancelled(null, 'Cancelled.');
    }

    return ok(
      {
        stopReason: round.stopReason,
        content: round.content,
        assistantText: round.assistantText,
        toolUses: round.toolUses,
        model: round.model || modelForProvider(prefs.plannerProvider, prefs.plannerModel) || COPILOT_DEFAULT_MODEL
      },
      'Copilot round complete.'
    );
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      return cancelled(null, 'Cancelled.');
    }
    return failure(
      null,
      error,
      error instanceof Error ? error.message : 'Copilot round failed.'
    );
  }
}

async function handleInterpretPrompt(
  prompt: string,
  project: MusicProject | null,
  options?: { jobId?: string }
): Promise<IpcResult<AIResponse | null>> {
  const targetProject = project ?? currentProject;

  if (!targetProject) {
    return cancelled(null, 'Create or open a project before using AI composition.');
  }

  const signal = options?.jobId ? signalForAiJob(options.jobId) : undefined;
  if (signal?.aborted) {
    return cancelled(null, 'Cancelled.');
  }

  try {
    const prefs = mergeUserPreferences(getMelodexSettingsStore().get('preferences'));
    const directive = parseComposerDirective(prompt);
    const response = await interpretPrompt(
      directive.prompt,
      targetProject,
      undefined,
      prefs.plannerProvider,
      prefs.plannerModel,
      signal ? { requireCloud: app.isPackaged, signal } : { requireCloud: app.isPackaged }
    );
    if (signal?.aborted) {
      return cancelled(null, 'Cancelled.');
    }
    const composerEnabled = prefs.llmComposerEnabled || directive.enabled;
    if (composerEnabled) {
      await attachLlmComposerToCreateSong(response, {
        enabled: true,
        userPrompt: directive.prompt,
        provider: prefs.plannerProvider,
        model: prefs.plannerModel,
        existingTracks: targetProject.tracks.map((track) => ({
          id: track.id,
          type: track.type,
          name: track.name,
          ...(track.instrumentId ? { instrumentId: track.instrumentId } : {}),
          ...(typeof track.gmProgram === 'number' ? { gmProgram: track.gmProgram } : {}),
        })),
      });
    }
    const providerNames: Record<typeof response.provider, string> = {
      gemini: 'Gemini',
      openai: 'OpenAI',
      anthropic: 'Anthropic'
    };
    const providerLabel = `${providerNames[response.provider]} (${response.model ?? 'model unknown'})`;
    return ok(response, `Interpreted with ${providerLabel}.`);
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      return cancelled(null, 'Cancelled.');
    }
    return failure(
      null,
      error,
      error instanceof Error ? error.message : 'Unable to interpret that prompt right now.'
    );
  }
}

async function handlePlanMusicalEdit(input: {
  prompt: string;
  project: MusicProject;
  provider: 'gemini' | 'openai' | 'anthropic';
  model?: string;
  selectedTrackIds?: string[];
  selectedClipIds?: string[];
  explicitClips?: import('../common/musicalContext').ExplicitClipContext[];
  focusedSectionId?: string | null;
  playbackLoop?: { startBar: number; endBar: number } | null;
  playheadBar?: number;
  jobId?: string;
}): Promise<IpcResult<(MusicalEditProposal & { rawPlannerJson?: unknown }) | null>> {
  if (app.isPackaged && !isAirouterConfigured()) {
    return failure(null, new Error('auth_required'), PACKAGED_CLOUD_AI_SIGN_IN);
  }

  const signal = input.jobId ? signalForAiJob(input.jobId) : undefined;
  if (signal?.aborted) {
    return cancelled(null, 'Cancelled.');
  }

  try {
    const hard = extractConstraintsFromPrompt(input.prompt, input.project);
    const context = buildEditContext(input.project, {
      selectedTrackIds: input.selectedTrackIds ?? [],
      selectedClipIds: input.selectedClipIds ?? [],
      ...(input.explicitClips && input.explicitClips.length > 0 ? { explicitClips: input.explicitClips } : {}),
      constraints: hard,
      ...(input.focusedSectionId !== undefined ? { focusedSectionId: input.focusedSectionId } : {}),
      ...(input.playbackLoop !== undefined ? { playbackLoop: input.playbackLoop } : {}),
      ...(input.playheadBar !== undefined ? { playheadBar: input.playheadBar } : {})
    });
    const plannerRequest = buildPlannerRequest(input.prompt, context);
    const { proposal, rawPlannerJson } = await planMusicalEdit(
      input.provider,
      signal ? { ...plannerRequest, signal } : plannerRequest,
      input.model
    );
    if (signal?.aborted) {
      return cancelled(null, 'Cancelled.');
    }
    const merged = mergeProposalConstraints(input.prompt, input.project, proposal);
    return ok(
      rawPlannerJson !== undefined ? { ...merged, rawPlannerJson } : merged,
      'Musical edit planned.'
    );
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      return cancelled(null, 'Cancelled.');
    }
    return failure(
      null,
      error,
      error instanceof Error ? error.message : 'Unable to plan that musical edit.'
    );
  }
}

async function handleListRecent(): Promise<IpcResult<ProjectMeta[]>> {
  try {
    const recent = await loadRecentProjects();
    return ok(recent, `Found ${recent.length} recent projects.`);
  } catch (error) {
    return failure([], error, 'Unable to load recent projects.');
  }
}

async function handleRemoveRecent(projectId: string): Promise<IpcResult<ProjectMeta[]>> {
  try {
    const updated = await removeRecentProject(projectId);
    return ok(updated, 'Removed from recent projects.');
  } catch (error) {
    return failure([], error, 'Unable to update recent projects.');
  }
}

async function handleOpenProjectById(projectId: string): Promise<IpcResult<MusicProject | null>> {
  try {
    const recent = await loadRecentProjects();
    const projectMeta = recent.find((p) => p.id === projectId);
    if (!projectMeta) {
      return failure(null, null, 'Project not found in recent projects.');
    }
    const filePath = resolveRecentProjectPath(projectMeta);
    currentProject = await loadProject(filePath);
    await addRecentProject(recentMetaFromProject(currentProject));
    const focused = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
    if (focused) {
      emitMissingAssetsIfAny(focused, currentProject);
    }
    return ok(currentProject, `Opened ${currentProject.name}.`);
  } catch (error) {
    const message = error instanceof RecentProjectOpenError
      ? error.message
      : 'Unable to open the project.';
    return failure(null, error, message);
  }
}

async function handleAudioImport(browserWindow: BrowserWindow): Promise<IpcResult<AudioImportResult | null>> {
  try {
    const result = await dialog.showOpenDialog(browserWindow, {
      title: 'Import Audio File',
      filters: [
        {
          name: 'Audio Files',
          extensions: ['mp3', 'wav', 'flac', 'm4a']
        }
      ],
      properties: ['openFile']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return cancelled(null, 'Import audio was cancelled.');
    }

    const [sourcePath] = result.filePaths;

    if (!sourcePath) {
      return cancelled(null, 'No file selected.');
    }

    let targetDir: string;
    if (currentProject?.filePath) {
      targetDir = join(dirname(currentProject.filePath), 'assets', 'audio');
    } else {
      targetDir = join(app.getPath('documents'), 'Melodex', 'assets', 'audio');
    }

    await mkdir(targetDir, { recursive: true });

    const originalFileName = basename(sourcePath);
    let targetPath = join(targetDir, originalFileName);
    let counter = 1;

    while (existsSync(targetPath)) {
      const ext = originalFileName.includes('.') ? originalFileName.slice(originalFileName.lastIndexOf('.')) : '';
      const nameWithoutExt = ext ? originalFileName.slice(0, originalFileName.lastIndexOf('.')) : originalFileName;
      targetPath = join(targetDir, `${nameWithoutExt}_${counter}${ext}`);
      counter++;
    }

    await copyFile(sourcePath, targetPath);

    const metadata = await mm.parseFile(targetPath);
    const audioData = metadata.format;

    const relativePath = targetPath.includes('Melodex')
      ? targetPath.slice(targetPath.indexOf('Melodex') + 'Melodex'.length + 1)
      : targetPath;

    const importResult: AudioImportResult = {
      filePath: relativePath,
      duration: audioData.duration ?? 0,
      sampleRate: audioData.sampleRate ?? 44100
    };

    return ok(importResult, `Imported ${originalFileName} (${Math.round(importResult.duration)}s).`);
  } catch (error) {
    return failure(null, error, 'Unable to import audio file.');
  }
}

async function handleAutoSave(project: MusicProject | null): Promise<IpcResult<boolean>> {
  const target = project ?? currentProject;

  if (!target?.filePath) {
    return cancelled(false, 'No saved project path yet — autosave skipped.');
  }

  try {
    await writeAutosaveCopy(target, target.filePath);
    return ok(true, 'Autosave written.');
  } catch (error) {
    return failure(false, error, 'Autosave failed.');
  }
}

async function handleRelinkAsset(
  projectPath: string,
  clipId: string,
  newFilePath: string
): Promise<IpcResult<MusicProject | null>> {
  try {
    const next = await relinkAudioAsset(projectPath, clipId, newFilePath);
    currentProject = next;
    return ok(next, 'Asset relinked.');
  } catch (error) {
    return failure(currentProject, error, 'Unable to relink asset.');
  }
}

async function handleListZipHistory(projectPath: string): Promise<IpcResult<ZipHistoryEntry[]>> {
  try {
    const rows = await listZipHistory(projectPath);
    return ok(rows, `${rows.length} snapshot(s).`);
  } catch (error) {
    return failure([], error, 'Unable to list version history.');
  }
}

async function handleReadHistorySnapshot(
  projectPath: string,
  historyFileName: string
): Promise<IpcResult<MusicProject | null>> {
  try {
    const snapshot = await readHistorySnapshot(projectPath, historyFileName);
    return ok(snapshot, 'Loaded snapshot.');
  } catch (error) {
    return failure(null, error, 'Unable to read snapshot.');
  }
}

async function handleSaveThumbnail(projectId: string, data: Uint8Array): Promise<IpcResult<string | null>> {
  try {
    const thumbPath = await saveThumbnailBuffer(projectId, Buffer.from(data));
    await attachThumbnailToRecent(projectId, thumbPath);
    return ok(thumbPath, 'Thumbnail saved.');
  } catch (error) {
    return failure(null, error, 'Unable to save thumbnail.');
  }
}

async function handleThumbnailDataUrl(absolutePath: string): Promise<IpcResult<string | null>> {
  try {
    if (!absolutePath || !existsSync(absolutePath)) {
      return ok(null, 'Thumbnail not found.');
    }

    const buf = await readFile(absolutePath);
    return ok(`data:image/png;base64,${buf.toString('base64')}`, 'Thumbnail loaded.');
  } catch (error) {
    return failure(null, error, 'Unable to read thumbnail.');
  }
}

async function handleCheckAutosaveRecovery(): Promise<IpcResult<AutosaveRecoveryCandidate | null>> {
  try {
    const recent = await loadRecentProjects();

    for (const entry of recent) {
      if (!entry.filePath) {
        continue;
      }

      const tildePath = autosavePathForProject(entry.filePath);

      if (!existsSync(tildePath)) {
        continue;
      }

      const mainExists = existsSync(entry.filePath);
      const tildeMtime = statSync(tildePath).mtimeMs;
      const mainMtime = mainExists ? statSync(entry.filePath).mtimeMs : 0;

      if (tildeMtime > mainMtime) {
        return ok(
          {
            projectPath: entry.filePath,
            autosavePath: tildePath,
            projectName: entry.name
          },
          'Newer autosave found.'
        );
      }
    }

    return ok(null, 'No autosave recovery candidate.');
  } catch (error) {
    return failure(null, error, 'Unable to check autosave recovery.');
  }
}

async function handleRestoreAutosave(projectPath: string): Promise<IpcResult<MusicProject | null>> {
  try {
    const tildePath = autosavePathForProject(projectPath);

    if (!existsSync(tildePath)) {
      return failure(currentProject, new Error('autosave missing'), 'Autosave file not found.');
    }

    await copyFile(tildePath, projectPath);
    await unlink(tildePath);
    currentProject = await loadProject(projectPath);
    return ok(currentProject, 'Restored from autosave.');
  } catch (error) {
    return failure(currentProject, error, 'Unable to restore autosave.');
  }
}

function runMidiCopilotPredict(payload: MidiCopilotPredictPayload) {
  try {
    return runMidiCopilotPredictTs(payload);
  } catch (error) {
    console.warn('[midiCopilot] predict error:', error);
    return { suggestions: [] };
  }
}

export function registerIpcHandlers(browserWindow: BrowserWindow): void {
  ipcMain.removeHandler(IPC_CHANNELS.appGetInfo);
  ipcMain.removeHandler(IPC_CHANNELS.projectNew);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpen);
  ipcMain.removeHandler(IPC_CHANNELS.projectSave);
  ipcMain.removeHandler(IPC_CHANNELS.projectExport);
  ipcMain.removeHandler(IPC_CHANNELS.projectExportMidi);
  ipcMain.removeHandler(IPC_CHANNELS.dialogOpenDirectory);
  ipcMain.removeHandler(IPC_CHANNELS.projectListRecent);
  ipcMain.removeHandler(IPC_CHANNELS.projectRemoveRecent);
  ipcMain.removeHandler(IPC_CHANNELS.projectOpenPath);
  ipcMain.removeHandler(IPC_CHANNELS.aiInterpretPrompt);
  ipcMain.removeHandler(IPC_CHANNELS.aiCancelJob);
  ipcMain.removeHandler(IPC_CHANNELS.aiFinishJob);
  ipcMain.removeHandler(IPC_CHANNELS.aiPlanMusicalEdit);
  ipcMain.removeHandler(IPC_CHANNELS.aiCopilotRound);
  ipcMain.removeHandler(IPC_CHANNELS.audioImportFile);
  ipcMain.removeHandler(IPC_CHANNELS.audioStartRemixAnalysis);
  ipcMain.removeHandler(IPC_CHANNELS.audioResolvePath);
  ipcMain.removeHandler(IPC_CHANNELS.audioReadFile);
  ipcMain.removeHandler(IPC_CHANNELS.projectAutoSave);
  ipcMain.removeHandler(IPC_CHANNELS.projectRelinkAsset);
  ipcMain.removeHandler(IPC_CHANNELS.projectListHistory);
  ipcMain.removeHandler(IPC_CHANNELS.projectReadHistorySnapshot);
  ipcMain.removeHandler(IPC_CHANNELS.projectSaveThumbnail);
  ipcMain.removeHandler(IPC_CHANNELS.projectThumbnailDataUrl);
  ipcMain.removeHandler(IPC_CHANNELS.projectCheckAutosaveRecovery);
  ipcMain.removeHandler(IPC_CHANNELS.projectRestoreAutosave);
  ipcMain.removeHandler(IPC_CHANNELS.midiCopilotPredict);
  ipcMain.removeHandler(IPC_CHANNELS.projectFoundationGenerate);
  ipcMain.removeHandler(IPC_CHANNELS.aiGenerateInstrument);
  ipcMain.removeHandler(IPC_CHANNELS.featuresGetMidiCopilot);
  ipcMain.removeHandler(IPC_CHANNELS.featuresSetMidiCopilot);
  ipcMain.removeHandler(IPC_CHANNELS.preferencesGet);
  ipcMain.removeHandler(IPC_CHANNELS.preferencesPatch);
  ipcMain.removeHandler(IPC_CHANNELS.aiProviderStatus);
  ipcMain.removeHandler(IPC_CHANNELS.exportGetRememberedDirectory);
  ipcMain.removeHandler(IPC_CHANNELS.webSearch);
  ipcMain.removeHandler(IPC_CHANNELS.authLogin);
  ipcMain.removeHandler(IPC_CHANNELS.authLogout);
  ipcMain.removeHandler(IPC_CHANNELS.authGetSession);
  ipcMain.removeHandler(IPC_CHANNELS.entitlementsGet);
  ipcMain.removeHandler(IPC_CHANNELS.billingManage);
  ipcMain.removeHandler(IPC_CHANNELS.creditsGet);
  ipcMain.removeHandler(IPC_CHANNELS.generationBegin);
  ipcMain.removeHandler(IPC_CHANNELS.generationComplete);
  ipcMain.removeHandler(IPC_CHANNELS.generationFail);
  ipcMain.removeHandler(IPC_CHANNELS.pluginScan);
  ipcMain.removeHandler(IPC_CHANNELS.pluginLoad);
  ipcMain.removeHandler(IPC_CHANNELS.pluginUnload);
  ipcMain.removeHandler(IPC_CHANNELS.pluginSetParam);
  ipcMain.removeHandler(IPC_CHANNELS.pluginGetState);
  ipcMain.removeHandler(IPC_CHANNELS.pluginOpenEditor);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiStatus);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiLatest);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiDownload);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiCancel);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiSearch);
  ipcMain.removeHandler(IPC_CHANNELS.contentMidiGetClip);

  ipcMain.handle(IPC_CHANNELS.appGetInfo, async () => {
    const features = packagedReleaseFeatures();
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      ...features
    };
  });

  ipcMain.handle(IPC_CHANNELS.dialogOpenDirectory, async (event, defaultPath: unknown) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? browserWindow;
    const def =
      typeof defaultPath === 'string' && defaultPath.trim().length > 0 ? defaultPath.trim() : app.getPath('music');
    const picked = await dialog.showOpenDialog(parent, {
      title: 'Export folder',
      defaultPath: def,
      properties: ['openDirectory', 'createDirectory']
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return null;
    }
    return picked.filePaths[0] ?? null;
  });

  ipcMain.handle(IPC_CHANNELS.projectNew, async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? browserWindow;
    return handleNewProject(parent);
  });
  ipcMain.handle(IPC_CHANNELS.projectOpen, async () => handleOpenProject(browserWindow));
  ipcMain.handle(IPC_CHANNELS.projectSave, async (_event, project: MusicProject | null) =>
    handleSaveProject(browserWindow, project)
  );
  ipcMain.handle(IPC_CHANNELS.projectAutoSave, async (_event, project: MusicProject | null) =>
    handleAutoSave(project)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectExport,
    async (_event, project: MusicProject | null, options?: Partial<ExportProjectOptions>) =>
      handleExportStems(browserWindow, project, options)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectExportMidi,
    async (
      _event,
      project: MusicProject | null,
      options?: { directory?: string; selectedTrackIds?: string[] }
    ) => {
      const projectToExport = project ?? currentProject;
      if (!projectToExport) {
        return cancelled(null, 'Create or open a project before exporting MIDI.');
      }

      try {
        const defaultDirectory = projectToExport.filePath
          ? dirname(projectToExport.filePath)
          : app.getPath('music');

        let directory = typeof options?.directory === 'string' ? options.directory.trim() : '';
        if (!directory) {
          const result = await dialog.showOpenDialog(browserWindow, {
            title: 'Export MIDI',
            defaultPath: defaultDirectory,
            properties: ['openDirectory', 'createDirectory']
          });
          if (result.canceled || result.filePaths.length === 0) {
            return cancelled(null, 'MIDI export was cancelled.');
          }
          directory = result.filePaths[0]!;
        }

        const result = await exportProjectMidi(projectToExport, directory, options?.selectedTrackIds);
        if (result.files.length === 0) {
          return failure(null, new Error('No MIDI notes'), 'No MIDI notes found to export.');
        }
        rememberExportDirectoryIfEnabled(directory);
        return ok({ files: result.files }, `Exported ${result.files.length} MIDI file(s).`);
      } catch (error) {
        return failure(null, error, 'Unable to export MIDI.');
      }
    }
  );
  ipcMain.handle(IPC_CHANNELS.projectListRecent, async () => handleListRecent());
  ipcMain.handle(IPC_CHANNELS.projectRemoveRecent, async (_event, projectId: string) =>
    handleRemoveRecent(projectId)
  );
  ipcMain.handle(IPC_CHANNELS.projectOpenPath, async (_event, filePath: string) =>
    handleOpenProjectPath(browserWindow, filePath)
  );
  ipcMain.handle(IPC_CHANNELS.projectOpenById, async (_event, projectId: string) =>
    handleOpenProjectById(projectId)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectRelinkAsset,
    async (_event, projectPath: string, clipId: string, newFilePath: string) =>
      handleRelinkAsset(projectPath, clipId, newFilePath)
  );
  ipcMain.handle(IPC_CHANNELS.projectListHistory, async (_event, projectPath: string) =>
    handleListZipHistory(projectPath)
  );
  ipcMain.handle(
    IPC_CHANNELS.projectReadHistorySnapshot,
    async (_event, projectPath: string, historyFileName: string) =>
      handleReadHistorySnapshot(projectPath, historyFileName)
  );
  ipcMain.handle(IPC_CHANNELS.projectSaveThumbnail, async (_event, projectId: string, data: Uint8Array) =>
    handleSaveThumbnail(projectId, data)
  );
  ipcMain.handle(IPC_CHANNELS.projectThumbnailDataUrl, async (_event, absolutePath: string) =>
    handleThumbnailDataUrl(absolutePath)
  );
  ipcMain.handle(IPC_CHANNELS.projectCheckAutosaveRecovery, async () => handleCheckAutosaveRecovery());
  ipcMain.handle(IPC_CHANNELS.projectRestoreAutosave, async (_event, projectPath: string) =>
    handleRestoreAutosave(projectPath)
  );
  ipcMain.handle(
    IPC_CHANNELS.aiInterpretPrompt,
    async (_event, prompt: string, project: MusicProject | null, options?: { jobId?: string }) =>
      handleInterpretPrompt(prompt, project, options)
  );
  ipcMain.handle(IPC_CHANNELS.aiCancelJob, async (_event, jobId: string) => {
    if (typeof jobId === 'string' && jobId.length > 0) {
      cancelMainAiJob(jobId);
    }
  });
  ipcMain.handle(IPC_CHANNELS.aiFinishJob, async (_event, jobId: string) => {
    if (typeof jobId === 'string' && jobId.length > 0) {
      endMainAiJob(jobId);
    }
  });
  ipcMain.handle(IPC_CHANNELS.aiPlanMusicalEdit, async (_event, input: Parameters<typeof handlePlanMusicalEdit>[0]) =>
    handlePlanMusicalEdit(input)
  );
  ipcMain.handle(
    IPC_CHANNELS.aiCopilotRound,
    async (event, project: MusicProject | null, messages: CopilotApiMessage[], jobId?: string | null) =>
      handleCopilotRound(event, project, messages, jobId)
  );
  ipcMain.handle(IPC_CHANNELS.audioImportFile, async () => handleAudioImport(browserWindow));
  ipcMain.handle(IPC_CHANNELS.audioStartRemixAnalysis, async (_event, result: AudioImportResult) => {
    console.log(`[${Date.now()}] [IPC] startRemixAnalysis called with:`, result.filePath);
    if (app.isPackaged) {
      browserWindow.webContents.send(IPC_CHANNELS.audioRemixProgress, {
        stage: 'project_build',
        message: PACKAGED_REMIX_UNAVAILABLE,
        progress: 0
      });
      return null;
    }
    try {
      const project = await runRemixPipeline(result, browserWindow);
      console.log(`[${Date.now()}] [IPC] runRemixPipeline returned project with tracks:`, { tracks: project?.tracks?.length ?? 0, id: project?.id });
      if (project) {
        browserWindow.webContents.send(IPC_CHANNELS.audioRemixComplete, project);
      }
      return project;
    } catch (error) {
      console.error(`[${Date.now()}] [IPC] runRemixPipeline error:`, error);
      return null;
    }
  });

  ipcMain.handle(IPC_CHANNELS.audioResolvePath, async (_event, relativePath: string) => {
    const documentsPath = app.getPath('documents');
    const fullPath = join(documentsPath, 'Melodex', relativePath);
    return fullPath;
  });

  ipcMain.handle(IPC_CHANNELS.audioReadFile, async (_event, pathInput: string) => {
    try {
      const { readFile } = await import('node:fs/promises');
      const documentsPath = app.getPath('documents');
      const cwdPath = process.cwd();

      const normalized = pathInput.startsWith('file://')
        ? fileURLToPath(pathInput)
        : decodeURIComponent(pathInput);

      const pathsToTry = [
        normalized,
        join(cwdPath, normalized),
        join(documentsPath, 'Melodex', normalized)
      ];

      for (const path of pathsToTry) {
        if (existsSync(path)) {
          return await readFile(path);
        }
      }

      console.error('[IPC] audioReadFile: file not found:', pathInput);
      return null;
    } catch (error) {
      console.error('[IPC] audioReadFile error:', error);
      return null;
    }
  });

  ipcMain.handle(IPC_CHANNELS.midiCopilotPredict, async (_event, payload: MidiCopilotPredictPayload) =>
    runMidiCopilotPredict(payload)
  );

  ipcMain.handle(
    IPC_CHANNELS.projectFoundationGenerate,
    async (_event, request: ProjectFoundationGenerateRequest, jobId?: string | null) => {
      const signal = typeof jobId === 'string' && jobId.length > 0 ? signalForAiJob(jobId) : undefined;
      try {
        if (signal?.aborted) {
          return cancelled(null, 'Cancelled.');
        }
        const result = await runProjectFoundationGenerate(request, signal);
        if (signal?.aborted) {
          return cancelled(null, 'Cancelled.');
        }
        return ok(
          result,
          result.ok
            ? 'Project Foundation Model generated document.'
            : 'PFM generation failed.'
        );
      } catch (error) {
        if (isAbortError(error) || signal?.aborted) {
          return cancelled(null, 'Cancelled.');
        }
        return failure(null, error, 'Unable to run Project Foundation Model.');
      }
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.aiGenerateInstrument,
    async (event, request: GenerateInstrumentRequest, jobId?: string | null) => {
      const signal = typeof jobId === 'string' && jobId.length > 0 ? signalForAiJob(jobId) : undefined;
      try {
        if (signal?.aborted) {
          return cancelled(null, 'Cancelled.');
        }
        const service = new InstrumentGenerationService((progress: InstrumentGenerationProgress) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send(IPC_CHANNELS.aiGenerateInstrumentProgress, progress);
          }
        }, new MireloAudioToMidiService());
        const projectFilePath = request.projectFilePath ?? currentProject?.filePath;
        const payload: GenerateInstrumentRequest = {
          ...request,
          ...(projectFilePath ? { projectFilePath } : {})
        };
        const result: GenerateInstrumentResult = await service.generate(payload, signal);
        if (signal?.aborted) {
          return cancelled(null, 'Cancelled.');
        }
        return ok(result, 'Instrument generated.');
      } catch (error) {
        if (isAbortError(error) || signal?.aborted) {
          return cancelled(null, 'Cancelled.');
        }
        return failure(null, error, 'Unable to generate instrument audio.');
      }
    }
  );

  ipcMain.handle(IPC_CHANNELS.featuresGetMidiCopilot, async () => {
    const feats = getMelodexSettingsStore().get('features');
    return { ...DEFAULT_MIDI_COPILOT, ...feats?.midiCopilot };
  });

  ipcMain.handle(IPC_CHANNELS.featuresSetMidiCopilot, (_event, partial: Partial<MidiCopilotSettings>) => {
    const storeRef = getMelodexSettingsStore();
    const prev = storeRef.get('features') ?? { midiCopilot: DEFAULT_MIDI_COPILOT };
    const nextMidi: MidiCopilotSettings = {
      ...DEFAULT_MIDI_COPILOT,
      ...prev.midiCopilot,
      ...partial
    };
    storeRef.set('features', { ...prev, midiCopilot: nextMidi });
  });

  ipcMain.handle(IPC_CHANNELS.preferencesGet, async () => {
    return mergeUserPreferences(getMelodexSettingsStore().get('preferences'));
  });

  ipcMain.handle(IPC_CHANNELS.preferencesPatch, async (_event, raw: unknown) => {
    const storeRef = getMelodexSettingsStore();
    const current = mergeUserPreferences(storeRef.get('preferences'));
    const patch = sanitizePreferencesPatch(raw);
    const next = applyPreferencesPatch(current, patch);
    storeRef.set('preferences', next);
    return next;
  });

  ipcMain.handle(IPC_CHANNELS.aiProviderStatus, async () => {
    return airouterProviderStatus();
  });

  ipcMain.handle(IPC_CHANNELS.exportGetRememberedDirectory, async () => {
    const storeRef = getMelodexSettingsStore();
    const prefs = mergeUserPreferences(storeRef.get('preferences'));
    if (!prefs.rememberLastExportLocation) {
      return null;
    }
    const stored = storeRef.get('export')?.lastExportDirectory;
    return typeof stored === 'string' && stored.trim().length > 0 ? stored : null;
  });

  ipcMain.handle(IPC_CHANNELS.webSearch, async (_event, query: string) => handleWebSearch(query));

  ipcMain.handle(IPC_CHANNELS.authLogin, async () => {
    const url = await beginDesktopLogin();
    startDesktopAuthCallbackWait({
      userDataDir: app.getPath('userData'),
      onEvent: (event) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) {
            win.webContents.send(IPC_CHANNELS.authHandoff, event);
          }
        }
      }
    });
    await shell.openExternal(url);
  });

  ipcMain.handle(IPC_CHANNELS.authLogout, async () => {
    await clearToken();
    clearEntitlementCache();
    const session: AuthPublicSession = getPublicSession();
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.authStateChanged, session);
        win.webContents.send(IPC_CHANNELS.entitlementsChanged, {
          planId: 'free',
          entitled: false,
          status: 'none',
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          generationLimit: 10,
          editLimit: 30,
          maxTracks: 8
        } satisfies EntitlementSnapshot);
      }
    }
  });

  ipcMain.handle(IPC_CHANNELS.authGetSession, async () => getPublicSession());

  ipcMain.handle(IPC_CHANNELS.entitlementsGet, async () => getEntitlements(true));

  ipcMain.handle(IPC_CHANNELS.creditsGet, async (): Promise<CreditBalance> => {
    const balance = await fetchCreditBalance();
    return balance ?? { available: 0, reserved: 0 };
  });

  ipcMain.handle(
    IPC_CHANNELS.generationBegin,
    async (
      _event,
      input: { prompt?: string; trackTypes?: string[]; provider?: string; idempotencyKey?: string; kind?: string }
    ): Promise<ControlPlaneResult<GenerationJobStart>> => {
      const prompt = typeof input?.prompt === 'string' ? input.prompt : '';
      const trackTypes = Array.isArray(input?.trackTypes)
        ? input.trackTypes.filter((value): value is string => typeof value === 'string')
        : [];
      const idempotencyKey =
        typeof input?.idempotencyKey === 'string' && input.idempotencyKey.trim().length > 0
          ? input.idempotencyKey.trim()
          : crypto.randomUUID();
      const result = await beginGenerationJob({
        prompt,
        trackTypes,
        provider: typeof input?.provider === 'string' ? input.provider : 'local',
        idempotencyKey
      });
      if (!result.ok) {
        return { ok: false, status: result.status, message: result.message };
      }
      const id = typeof result.data?.id === 'string' ? result.data.id : '';
      if (!id) {
        return { ok: false, status: 502, message: 'Unable to complete that request.' };
      }
      return { ok: true, data: { id, status: typeof result.data.status === 'string' ? result.data.status : 'reserved' } };
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.generationComplete,
    async (_event, id: string): Promise<ControlPlaneResult<GenerationJobStart>> => {
      if (typeof id !== 'string' || id.length === 0) {
        return { ok: false, status: 400, message: 'Unable to complete that request.' };
      }
      const result = await completeGenerationJob(id);
      if (result.ok || result.status === 409) {
        void fetchEntitlements().then((snapshot) => {
          for (const win of BrowserWindow.getAllWindows()) {
            if (!win.isDestroyed()) {
              win.webContents.send(IPC_CHANNELS.entitlementsChanged, snapshot);
            }
          }
        });
      }
      if (!result.ok) {
        if (result.status === 409) {
          return { ok: true, data: { id, status: 'completed' } };
        }
        return { ok: false, status: result.status, message: result.message };
      }
      return {
        ok: true,
        data: { id, status: typeof result.data?.status === 'string' ? result.data.status : 'completed' }
      };
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.generationFail,
    async (_event, id: string, error?: string): Promise<ControlPlaneResult<GenerationJobStart>> => {
      if (typeof id !== 'string' || id.length === 0) {
        return { ok: false, status: 400, message: 'Unable to complete that request.' };
      }
      const result = await failGenerationJob(id, typeof error === 'string' && error.length > 0 ? error : 'failed');
      if (result.ok || result.status === 409) {
        void fetchEntitlements().then((snapshot) => {
          for (const win of BrowserWindow.getAllWindows()) {
            if (!win.isDestroyed()) {
              win.webContents.send(IPC_CHANNELS.entitlementsChanged, snapshot);
            }
          }
        });
      }
      if (!result.ok) {
        if (result.status === 409) {
          return { ok: true, data: { id, status: 'failed' } };
        }
        return { ok: false, status: result.status, message: result.message };
      }
      return { ok: true, data: { id, status: typeof result.data?.status === 'string' ? result.data.status : 'failed' } };
    }
  );

  ipcMain.handle(IPC_CHANNELS.billingManage, async () => {
    await shell.openExternal(`${melodexApiBaseUrl()}/app/account`);
  });

  ipcMain.handle(IPC_CHANNELS.libraryScanSamples, async () => {
    try {
      const samples = await scanLibrarySamples();
      return ok(samples, 'Samples scanned');
    } catch (error) {
      return failure([], error, 'Failed to scan samples');
    }
  });

  ipcMain.handle(IPC_CHANNELS.libraryAddSampleFolder, async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) ?? browserWindow;
      const result = await pickAndRegisterSampleFolder(win);
      return ok(result, result.folderPath ? 'Sample folder added' : 'No folder selected');
    } catch (error) {
      return failure({ folderPath: null, samples: [] as LibrarySample[] }, error, 'Failed to add sample folder');
    }
  });

  const midiContentRuntime = () => ({
    userDataPath: app.getPath('userData'),
    apiBaseUrl: melodexApiBaseUrl()
  });

  ipcMain.handle(IPC_CHANNELS.contentMidiStatus, async () => getMidiContentStatus(app.getPath('userData')));

  ipcMain.handle(IPC_CHANNELS.contentMidiLatest, async () => {
    try {
      const latest = await fetchMidiCoreLatest(midiContentRuntime());
      return ok(latest, 'MIDI pack metadata');
    } catch (error) {
      return failure(null, error, 'Unable to check MIDI library updates');
    }
  });

  ipcMain.handle(IPC_CHANNELS.contentMidiDownload, async (event) => {
    try {
      const sender = event.sender;
      const status = await downloadAndInstallMidiCore(midiContentRuntime(), (progress) => {
        if (!sender.isDestroyed()) {
          sender.send(IPC_CHANNELS.contentMidiProgress, progress);
        }
      });
      return ok(status, 'MIDI library installed');
    } catch (error) {
      return failure(null, error, 'MIDI library download failed');
    }
  });

  ipcMain.handle(IPC_CHANNELS.contentMidiCancel, async () => {
    cancelMidiContentDownload();
  });

  ipcMain.handle(IPC_CHANNELS.contentMidiSearch, async (_event, query: unknown, category: unknown) => {
    const q = typeof query === 'string' ? query : '';
    const cat = typeof category === 'string' ? category : null;
    return searchInstalledMidiClips(app.getPath('userData'), q, cat);
  });

  ipcMain.handle(IPC_CHANNELS.contentMidiGetClip, async (_event, clipId: unknown) => {
    if (typeof clipId !== 'string' || clipId.length === 0) {
      return null;
    }
    return getInstalledMidiClip(app.getPath('userData'), clipId);
  });

  ipcMain.handle(IPC_CHANNELS.pluginScan, async () => {
    if (app.isPackaged) {
      return failure([], new Error('plugins_unavailable'), PACKAGED_PLUGINS_UNAVAILABLE);
    }
    try {
      const plugins = await scanPlugins();
      return ok(plugins, `Found ${plugins.length} plugins`);
    } catch (error) {
      return failure([], error, 'Plugin scan failed');
    }
  });

  ipcMain.handle(IPC_CHANNELS.pluginLoad, async (_event, trackId: string, slot: PluginSlot) => {
    if (app.isPackaged) {
      return failure(
        { success: false, error: PACKAGED_PLUGINS_UNAVAILABLE, slot } satisfies PluginLoadResult,
        new Error('plugins_unavailable'),
        PACKAGED_PLUGINS_UNAVAILABLE
      );
    }
    try {
      const result = await loadPlugin(trackId, slot);
      return ok(result, result.success ? 'Plugin loaded' : result.error ?? 'Plugin load failed');
    } catch (error) {
      return failure(
        { success: false, error: error instanceof Error ? error.message : 'load failed', slot } satisfies PluginLoadResult,
        error,
        'Plugin load failed'
      );
    }
  });

  ipcMain.handle(IPC_CHANNELS.pluginUnload, async (_event, slotId: string) => {
    try {
      await unloadPlugin(slotId);
      return ok({ success: true }, 'Plugin unloaded');
    } catch (error) {
      return failure({ success: false }, error, 'Plugin unload failed');
    }
  });

  ipcMain.handle(IPC_CHANNELS.pluginSetParam, async (_event, slotId: string, paramId: string, value: number) => {
    try {
      await setPluginParam(slotId, paramId, value);
      return ok({ success: true }, 'Parameter updated');
    } catch (error) {
      return failure({ success: false }, error, 'Parameter update failed');
    }
  });

  ipcMain.handle(IPC_CHANNELS.pluginGetState, async () => {
    try {
      return ok(getPluginState(), 'Plugin host status');
    } catch (error) {
      return failure(getPluginState(), error, 'Plugin host status unavailable');
    }
  });

  ipcMain.handle(IPC_CHANNELS.pluginOpenEditor, async (_event, slotId: string) => {
    try {
      const result = await openPluginEditor(slotId);
      return ok(result, result.success ? 'Editor opened' : result.error ?? 'Editor unavailable');
    } catch (error) {
      return failure(
        { success: false, error: error instanceof Error ? error.message : 'editor failed' },
        error,
        'Unable to open plugin editor'
      );
    }
  });
}
