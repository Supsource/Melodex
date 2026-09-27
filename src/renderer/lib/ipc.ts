import JSZip from 'jszip';

import { PLAN_CATALOG } from '@common/planCatalog';
import { ensureProjectArrangement } from '@common/project';
import { TRACK_COLORS } from '@common/trackColors';
import type {
  AIResponse,
  AppInfo,
  AuthHandoffEvent,
  AuthPublicSession,
  EntitlementSnapshot,
  CreditBalance,
  ControlPlaneResult,
  GenerationJobStart,
  AutosaveRecoveryCandidate,
  CopilotApiMessage,
  CopilotStreamEvent,
  DesktopBridge,
  ElectronBridge,
  ExportJobProgress,
  ExportProjectOptions,
  ExportProjectResult,
  IpcResult,
  LibrarySample,
  MenuAction,
  MissingAssetRef,
  MusicProject,
  ProjectManifest,
  ProjectMeta,
  ScannedPlugin,
  Track,
  TrackMidiData,
  TrackType,
  UpdateStatus,
  WebSearchResponse,
  ZipHistoryEntry
} from '@common/types';
import type {
  MidiContentClipMeta,
  MidiContentDownloadProgress,
  MidiContentInstallStatus,
  MidiContentPackLatest,
  MidiLibraryClipDetail
} from '@common/midiContentPack';
import { PROJECT_VERSION as PROJECT_VERSION_VALUE } from '@common/types';
import { DEFAULT_USER_PREFERENCES } from '@common/userPreferences';
import { isReadableProjectVersion, normalizeProjectVersion } from '@lib/normalizeProjectVersion';

function createFallbackResult<T>(message: string, data: T): IpcResult<T> {
  return {
    success: false,
    data,
    message
  };
}

const DEFAULT_TRACK_COLORS = TRACK_COLORS;

const TRACK_LABELS: Record<TrackType, string> = {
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

const MIME_MUSIC_PROJECT = 'application/octet-stream';

function createEmptyMidiData(template: TrackMidiData['template'] = 'lofi'): TrackMidiData {
  return {
    clips: [],
    template,
    noteDensity: 0.5,
    intensity: 0.5,
    registerHint: 'mid',
    mood: 'chill'
  };
}

function createTrack(type: TrackType, overrides?: Partial<Track>): Track {
  return {
    id: crypto.randomUUID(),
    name: TRACK_LABELS[type],
    type,
    clips: [],
    color: DEFAULT_TRACK_COLORS[type],
    volume: type === 'drums' ? -3 : type === 'bass' ? -4 : type === 'fx' || type === 'ambient' ? -10 : -6,
    pan: 0,
    muted: false,
    solo: false,
    userCreated: false,
    midiData: createEmptyMidiData(
      type === 'drums' || type === 'percussion' || type === 'lead'
        ? 'hiphop'
        : type === 'strings' || type === 'ambient'
          ? 'cinematic'
          : 'lofi'
    ),
    ...overrides
  };
}

function createBrowserProject(name = 'Untitled Project'): MusicProject {
  const now = new Date().toISOString();

  return ensureProjectArrangement({
    version: PROJECT_VERSION_VALUE,
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    bpm: 85,
    key: 'A Minor',
    timeSignature: '4/4',
    arrangement: [
      { id: 'section-1-intro', type: 'intro', startBar: 1, length: 4 },
      { id: 'section-2-verse', type: 'verse', startBar: 5, length: 8 },
      { id: 'section-3-chorus', type: 'chorus', startBar: 13, length: 8 },
      { id: 'section-4-outro', type: 'outro', startBar: 21, length: 4 }
    ],
    tracks: [],
    metadata: {
      template: 'default',
      style: 'lofi',
      sceneLabels: ['intro', 'verse', 'chorus', 'bridge', 'outro']
    },
    durationBars: 32
  });
}

function sanitizeFilename(name: string, extension: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return `${base || 'untitled-project'}.${extension}`;
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = fileName;
  anchor.click();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function promptForFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';

    input.addEventListener(
      'change',
      () => {
        resolve(input.files?.[0] ?? null);
        input.remove();
      },
      { once: true }
    );

    document.body.appendChild(input);
    input.click();
  });
}

function validateProjectManifest(manifest: unknown): ProjectManifest {
  if (typeof manifest !== 'object' || manifest === null) {
    throw new Error('Project manifest is invalid.');
  }

  const candidate = manifest as Partial<ProjectManifest>;

  if (!isReadableProjectVersion(typeof candidate.version === 'string' ? candidate.version : undefined)) {
    throw new Error(`Unsupported project version "${String(candidate.version)}".`);
  }

  if (!Array.isArray(candidate.tracks)) {
    throw new Error('Project manifest is missing track data.');
  }

  const normalizedCandidate = normalizeProjectVersion(candidate as MusicProject);
  return { ...normalizedCandidate, version: PROJECT_VERSION_VALUE } as unknown as ProjectManifest;
}

async function serializeProject(project: MusicProject): Promise<Blob> {
  const zip = new JSZip();
  const normalizedProject: MusicProject = {
    ...project,
    version: PROJECT_VERSION_VALUE,
    updatedAt: new Date().toISOString()
  };
  const manifest: ProjectManifest = {
    version: PROJECT_VERSION_VALUE,
    id: normalizedProject.id,
    name: normalizedProject.name,
    createdAt: normalizedProject.createdAt,
    updatedAt: normalizedProject.updatedAt,
    bpm: normalizedProject.bpm,
    key: normalizedProject.key,
    timeSignature: normalizedProject.timeSignature,
    arrangement: normalizedProject.arrangement,
    tracks: normalizedProject.tracks,
    metadata: normalizedProject.metadata
  };
  const tracksFolder = zip.folder('tracks');

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.folder('history');

  normalizedProject.tracks.forEach((track) => {
    tracksFolder?.file(`${track.id}.json`, JSON.stringify(track, null, 2));
  });

  return zip.generateAsync({
    type: 'blob',
    mimeType: MIME_MUSIC_PROJECT,
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });
}

async function deserializeProject(file: File): Promise<MusicProject> {
  const zip = await JSZip.loadAsync(file);
  const manifestFile = zip.file('manifest.json');

  if (!manifestFile) {
    throw new Error('Invalid .musicproj archive: missing manifest.json.');
  }

  const manifest = validateProjectManifest(JSON.parse(await manifestFile.async('string')) as unknown);

  await Promise.all(
    manifest.tracks.map(async (track) => {
      const trackFile = zip.file(`tracks/${track.id}.json`);

      if (!trackFile) {
        throw new Error(`Project archive is missing tracks/${track.id}.json.`);
      }

      await trackFile.async('string');
    })
  );

  return {
    ...manifest,
    filePath: file.name
  };
}

async function exportBrowserStemBundle(project: MusicProject): Promise<void> {
  const zip = new JSZip();

  zip.file(
    'README.txt',
    [
      'Melodex Studio browser export preview',
      '',
      'Browser mode cannot render offline audio.',
      'This preview bundle lists the tracks and export structure that the desktop app will write as real stems and a master file.'
    ].join('\n')
  );

  project.tracks.forEach((track, index) => {
    zip.file(
      `${String(index + 1).padStart(2, '0')}-${sanitizeFilename(track.name, 'txt')}`,
      [`Track: ${track.name}`, `Type: ${track.type}`, `Volume: ${track.volume} dB`, `Pan: ${track.pan}`].join('\n')
    );
  });

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  downloadBlob(blob, sanitizeFilename(`${project.name}-stems`, 'zip'));
}

const fallbackBridge: DesktopBridge = {
  app: {
    async getInfo(): Promise<AppInfo> {
      return {
        name: 'Melodex Studio',
        version: 'dev',
        platform: 'darwin',
        packaged: false,
        copilotLlm: false,
        plugins: false,
        audioRemix: false,
        ffmpegExport: false,
        midiCopilot: false,
        exportCodecs: ['wav24']
      };
    },
    async readAssetFile(_relativePath: string): Promise<Uint8Array> {
      throw new Error('Asset file access is unavailable in browser mode.');
    },
    onCloseRequest(_listener: (quit: boolean) => void) {
      return () => undefined;
    },
    async confirmClose(_quit: boolean): Promise<void> {
      return undefined;
    }
  },
  dialog: {
    async openDirectory(): Promise<string | null> {
      return null;
    }
  },
  project: {
    async newProject(): Promise<IpcResult<MusicProject | null>> {
      return {
        success: true,
        data: createBrowserProject(),
        message: 'Started a new browser project. Save will download a .musicproj file.'
      };
    },
    async openProject(): Promise<IpcResult<MusicProject | null>> {
      try {
        const file = await promptForFile('.musicproj,application/octet-stream');

        if (!file) {
          return {
            success: false,
            data: null,
            message: 'Open project was cancelled.',
            cancelled: true
          };
        }

        const project = await deserializeProject(file);

        return {
          success: true,
          data: project,
          message: `Opened ${project.name} from browser storage.`
        };
      } catch (error) {
        return {
          success: false,
          data: null,
          message: error instanceof Error ? error.message : 'Unable to open the selected project.'
        };
      }
    },
    async saveProject(project: MusicProject): Promise<IpcResult<MusicProject | null>> {
      try {
        const savedProject = {
          ...project,
          updatedAt: new Date().toISOString(),
          ...(project.filePath ? {} : { filePath: sanitizeFilename(project.name, 'musicproj') })
        };
        const blob = await serializeProject(savedProject);

        downloadBlob(blob, savedProject.filePath ?? sanitizeFilename(savedProject.name, 'musicproj'));

        return {
          success: true,
          data: savedProject,
          message: 'Downloaded project archive from browser mode.'
        };
      } catch (error) {
        return {
          success: false,
          data: null,
          message: error instanceof Error ? error.message : 'Unable to save the current project.'
        };
      }
    },
    async exportProject(
      project: MusicProject,
      _options?: Partial<ExportProjectOptions>
    ): Promise<IpcResult<ExportProjectResult | null>> {
      try {
        await exportBrowserStemBundle(project);

        return {
          success: true,
          data: {
            success: true,
            files: [sanitizeFilename(`${project.name}-stems`, 'zip')]
          },
          message: 'Downloaded a browser stem export preview bundle.'
        };
      } catch (error) {
        return {
          success: false,
          data: null,
          message: error instanceof Error ? error.message : 'Unable to export stems in browser mode.'
        };
      }
    },
    async exportMidi(
      _project: MusicProject,
      _options?: { directory?: string; selectedTrackIds?: string[] }
    ): Promise<IpcResult<{ files: string[] } | null>> {
      return {
        success: false,
        data: null,
        message: 'MIDI export requires the Electron shell.'
      };
    },
    async listRecent(): Promise<IpcResult<ProjectMeta[]>> {
      try {
        const stored = localStorage.getItem('melodex-studio.recent-projects');
        const recent = stored ? (JSON.parse(stored) as ProjectMeta[]) : [];
        return {
          success: true,
          data: recent,
          message: `Found ${recent.length} recent projects.`
        };
      } catch {
        return {
          success: true,
          data: [],
          message: 'Found 0 recent projects.'
        };
      }
    },
    async removeRecent(projectId: string): Promise<IpcResult<ProjectMeta[]>> {
      try {
        const stored = localStorage.getItem('melodex-studio.recent-projects');
        const recent = stored ? (JSON.parse(stored) as ProjectMeta[]) : [];
        const updated = recent.filter((p) => p.id !== projectId);
        localStorage.setItem('melodex-studio.recent-projects', JSON.stringify(updated));
        return {
          success: true,
          data: updated,
          message: 'Removed from recent projects.'
        };
      } catch (error) {
        return {
          success: false,
          data: [],
          message: error instanceof Error ? error.message : 'Unable to update recent projects.'
        };
      }
    },
    async openProjectPath(_filePath: string): Promise<IpcResult<MusicProject | null>> {
      return createFallbackResult(
        'Opening project by path is only available in the Electron shell.',
        null
      );
    },
    async openProjectById(_projectId: string): Promise<IpcResult<MusicProject | null>> {
      return createFallbackResult(
        'Opening project by ID is only available in the Electron shell.',
        null
      );
    },
    onExportProgress(_listener: (progress: ExportJobProgress) => void) {
      return () => undefined;
    },
    onExportStemTrackProgress(_listener) {
      return () => undefined;
    },
    async autoSave(): Promise<IpcResult<boolean>> {
      return createFallbackResult('Autosave requires the Electron shell.', false);
    },
    onAssetsMissing(_listener: (items: MissingAssetRef[]) => void) {
      return () => undefined;
    },
    async relinkAsset(): Promise<IpcResult<MusicProject | null>> {
      return createFallbackResult('Asset relink requires the Electron shell.', null);
    },
    async listZipHistory(): Promise<IpcResult<ZipHistoryEntry[]>> {
      return createFallbackResult('Version history requires the Electron shell.', []);
    },
    async readHistorySnapshot(): Promise<IpcResult<MusicProject | null>> {
      return createFallbackResult('Version history requires the Electron shell.', null);
    },
    async saveThumbnail(): Promise<IpcResult<string | null>> {
      return createFallbackResult('Thumbnails require the Electron shell.', null);
    },
    async getThumbnailDataUrl(): Promise<IpcResult<string | null>> {
      return createFallbackResult('Thumbnails require the Electron shell.', null);
    },
    async checkAutosaveRecovery(): Promise<IpcResult<AutosaveRecoveryCandidate | null>> {
      return createFallbackResult('Autosave recovery requires the Electron shell.', null);
    },
    async restoreAutosave(): Promise<IpcResult<MusicProject | null>> {
      return createFallbackResult('Autosave restore requires the Electron shell.', null);
    }
  },
  ai: {
    async interpretPrompt(_prompt: string, _project?: MusicProject): Promise<IpcResult<AIResponse | null>> {
      return createFallbackResult(
        'AI interpreter unavailable. Launch the Electron shell to use project actions.',
        null
      );
    },
    async planMusicalEdit(_input: {
      prompt: string;
      project: MusicProject;
      provider: 'gemini' | 'openai' | 'anthropic';
      model?: string;
      selectedTrackIds?: string[];
      selectedClipIds?: string[];
      explicitClips?: import('../../common/musicalContext').ExplicitClipContext[];
      focusedSectionId?: string | null;
      playbackLoop?: { startBar: number; endBar: number } | null;
      playheadBar?: number;
    }) {
      return createFallbackResult(
        'Musical edit planner requires the Electron shell.',
        null
      );
    },
    async copilotRound(): Promise<
      IpcResult<{
        stopReason: string | null;
        content: CopilotApiMessage;
        assistantText: string;
        toolUses: Array<{ id: string; name: string; input: Record<string, unknown> }>;
        model: string;
      } | null>
    > {
      return createFallbackResult('Copilot requires the Electron shell.', null);
    },
    onCopilotStream(_listener: (event: CopilotStreamEvent) => void) {
      return () => undefined;
    },
    async generateProjectFoundation() {
      return createFallbackResult(
        'Project Foundation Model requires the Electron shell.',
        null
      );
    },
    async generateInstrument() {
      return createFallbackResult('Instrument generation requires the Electron shell.', null);
    },
    onGenerateInstrumentProgress() {
      return () => undefined;
    },
    async getProviderStatus() {
      return { gemini: false, openai: false, anthropic: false };
    }
  },
  preferences: {
    async get() {
      return { ...DEFAULT_USER_PREFERENCES };
    },
    async patch(partial) {
      return { ...DEFAULT_USER_PREFERENCES, ...partial };
    }
  },
  exportLocation: {
    async getRememberedDirectory() {
      return null;
    }
  },
  menu: {
    onAction(_listener: (action: MenuAction) => void) {
      return () => undefined;
    }
  },
  exporter: {
    sendReady() {
      return undefined;
    },
    onStart(_listener) {
      return () => undefined;
    },
    sendProgress(_payload) {
      return undefined;
    },
    sendComplete(_payload) {
      return undefined;
    },
    sendError(_jobId, _message) {
      return undefined;
    },
    async writeFile() {
      throw new Error('Export renderer is unavailable in browser mode.');
    },
    async runFfmpegJob(): Promise<{ exitCode: number; stderr: string }> {
      return { exitCode: 1, stderr: 'Browser mode stub — FFmpeg IPC is unavailable.' };
    }
  },
  audio: {
    async importFile(): Promise<IpcResult<null>> {
      return createFallbackResult('Audio import is only available in the Electron shell.', null);
    },
    async startRemixAnalysis(): Promise<MusicProject | null> {
      return null;
    },
    onRemixProgress(_listener): () => void {
      return () => undefined;
    },
    onRemixComplete(_listener): () => void {
      return () => undefined;
    },
    async resolveAudioPath(): Promise<string | null> {
      return null;
    },
    async readAudioFile(): Promise<Uint8Array | null> {
      return null;
    }
  },
  library: {
    async scanSamples() {
      return createFallbackResult('Sample library requires the Electron shell.', [] as LibrarySample[]);
    },
    async addSampleFolder() {
      return createFallbackResult('Sample library requires the Electron shell.', {
        folderPath: null as string | null,
        samples: [] as LibrarySample[]
      });
    }
  },
  content: {
    midi: {
      async status(): Promise<MidiContentInstallStatus> {
        return {
          installed: false,
          packId: 'midi-core',
          packVersion: null,
          clipCount: 0,
          sha256: null,
          installedAt: null
        };
      },
      async latest() {
        return createFallbackResult('MIDI library requires the Electron shell.', null as MidiContentPackLatest | null);
      },
      async download() {
        return createFallbackResult('MIDI library requires the Electron shell.', null as MidiContentInstallStatus | null);
      },
      async cancel() {},
      onProgress(_listener: (progress: MidiContentDownloadProgress) => void) {
        return () => undefined;
      },
      async search(_query: string, _category?: string | null): Promise<MidiContentClipMeta[]> {
        return [];
      },
      async getClip(_id: string): Promise<MidiLibraryClipDetail | null> {
        return null;
      }
    }
  },
  midiCopilot: {
    async predict() {
      return { suggestions: [] };
    }
  },
  features: {
    async getMidiCopilot() {
      return { enabled: false, aggressiveness: 'balanced' };
    },
    async setMidiCopilot() {}
  },
  plugins: {
    async scan() {
      return createFallbackResult('Plugin host requires the Electron shell.', [] as ScannedPlugin[]);
    },
    async load(_trackId, slot) {
      return createFallbackResult('Plugin host requires the Electron shell.', {
        success: false,
        error: 'Unavailable in browser mode',
        slot
      });
    },
    async unload() {
      return createFallbackResult('Plugin host requires the Electron shell.', { success: false });
    },
    async setParam() {
      return createFallbackResult('Plugin host requires the Electron shell.', { success: false });
    },
    async getState() {
      return createFallbackResult('Plugin host requires the Electron shell.', {
        available: false,
        hostKind: 'none' as const,
        nativeAudio: false,
        scanning: false,
        loadedCount: 0,
        message: 'Browser mode'
      });
    },
    async openEditor() {
      return createFallbackResult('Plugin host requires the Electron shell.', {
        success: false,
        error: 'Unavailable in browser mode'
      });
    }
  },
  async webSearch(_query: string): Promise<WebSearchResponse> {
    return {
      results: [],
      error: 'Web search requires the Electron shell.'
    };
  },
  auth: {
    async login(): Promise<void> {
      return undefined;
    },
    async logout(): Promise<void> {
      return undefined;
    },
    async getSession(): Promise<AuthPublicSession> {
      return { isAuthenticated: true, user: null };
    },
    onAuthState(_listener: (session: AuthPublicSession) => void): () => void {
      return () => undefined;
    },
    onHandoff(_listener: (event: AuthHandoffEvent) => void): () => void {
      return () => undefined;
    }
  },
  entitlements: {
    async get(): Promise<EntitlementSnapshot> {
      return {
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
      };
    },
    onChanged(_listener: (snapshot: EntitlementSnapshot) => void): () => void {
      return () => undefined;
    },
    async manageBilling(): Promise<void> {
      return undefined;
    },
    async getCredits(): Promise<CreditBalance> {
      return { available: 0, reserved: 0 };
    }
  },
  controlPlane: {
    async beginGeneration(): Promise<ControlPlaneResult<GenerationJobStart>> {
      return { ok: false, status: 503, message: 'Melodex is temporarily unavailable. Try again in a moment.' };
    },
    async completeGeneration(): Promise<ControlPlaneResult<GenerationJobStart>> {
      return { ok: false, status: 503, message: 'Melodex is temporarily unavailable. Try again in a moment.' };
    },
    async failGeneration(): Promise<ControlPlaneResult<GenerationJobStart>> {
      return { ok: false, status: 503, message: 'Melodex is temporarily unavailable. Try again in a moment.' };
    }
  },
  updater: {
    async getStatus() {
      return { status: 'idle' as const };
    },
    async download() {
      return undefined;
    },
    async install() {
      return undefined;
    },
    onStatus(_listener: (status: UpdateStatus) => void) {
      return () => undefined;
    }
  }
};

function adaptElectronBridge(bridge: ElectronBridge): DesktopBridge {
  const projectApi = bridge.project as ElectronBridge['project'] & {
    onExportStemTrackProgress?: DesktopBridge['project']['onExportStemTrackProgress'];
  };
  const exporterApi = bridge.exporter as ElectronBridge['exporter'] & {
    runFfmpegJob?: DesktopBridge['exporter']['runFfmpegJob'];
  };
  return {
    app: bridge.app,
    dialog:
      bridge.dialog ??
      (fallbackBridge.dialog as NonNullable<DesktopBridge['dialog']>),
    ai: bridge.ai,
    project: {
      ...projectApi,
      exportProject: bridge.project.exportProject,
      exportMidi: bridge.project.exportMidi,
      onExportProgress: bridge.project.onExportProgress,
      onExportStemTrackProgress:
        projectApi.onExportStemTrackProgress ?? (() => () => undefined)
    },
    menu: bridge.menu,
    exporter: {
      ...exporterApi,
      runFfmpegJob:
        exporterApi.runFfmpegJob ??
        (async () => ({ exitCode: 1, stderr: 'FFmpeg bridge unavailable.' }))
    },
    audio: bridge.audio,
    library: bridge.library ?? fallbackBridge.library,
    content: {
      midi: {
        ...fallbackBridge.content.midi,
        ...(bridge.content?.midi ?? {})
      }
    },
    midiCopilot: bridge.midiCopilot ?? fallbackBridge.midiCopilot,
    features: bridge.features,
    preferences: bridge.preferences ?? fallbackBridge.preferences,
    exportLocation: bridge.exportLocation ?? fallbackBridge.exportLocation,
    plugins: bridge.plugins ?? fallbackBridge.plugins,
    webSearch: bridge.webSearch,
    auth: bridge.auth ?? fallbackBridge.auth,
    entitlements: {
      get: bridge.entitlements?.get ?? fallbackBridge.entitlements.get,
      onChanged: bridge.entitlements?.onChanged ?? fallbackBridge.entitlements.onChanged,
      manageBilling: bridge.entitlements?.manageBilling ?? fallbackBridge.entitlements.manageBilling,
      getCredits: bridge.entitlements?.getCredits ?? fallbackBridge.entitlements.getCredits
    },
    controlPlane: bridge.controlPlane ?? fallbackBridge.controlPlane,
    updater: bridge.updater ?? fallbackBridge.updater
  };
}

export function hasElectronBridge(): boolean {
  return typeof window !== 'undefined' && Boolean(window.electron);
}

export function getDesktopApi(): DesktopBridge {
  if (typeof window === 'undefined') {
    return fallbackBridge;
  }

  if (window.electron) {
    return adaptElectronBridge(window.electron);
  }

  return fallbackBridge;
}
