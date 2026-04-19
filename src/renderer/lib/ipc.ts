import JSZip from 'jszip';

import { ensureProjectArrangement } from '@common/project';
import type {
  AIResponse,
  AppInfo,
  DesktopBridge,
  ElectronBridge,
  ExportJobProgress,
  ExportProjectOptions,
  ExportProjectResult,
  IpcResult,
  MenuAction,
  MusicProject,
  ProjectManifest,
  ProjectMeta,
  Track,
  TrackMidiData,
  TrackType
} from '@common/types';
import { PROJECT_VERSION as PROJECT_VERSION_VALUE } from '@common/types';

function createFallbackResult<T>(message: string, data: T): IpcResult<T> {
  return {
    success: false,
    data,
    message
  };
}

const DEFAULT_TRACK_COLORS: Record<TrackType, string> = {
  drums: '#ff7a59',
  kick: '#ff7a59',
  snare: '#ff7a59',
  hihat: '#ff7a59',
  clap: '#ff7a59',
  percussion: '#ff9b71',
  bass: '#58d5ff',
  sub_bass: '#58d5ff',
  synth_bass: '#58d5ff',
  piano: '#ffd166',
  electric_piano: '#ffd166',
  organ: '#ffd166',
  pads: '#b785ff',
  ambient_pad: '#b785ff',
  choir_pad: '#b785ff',
  lead: '#ff9ecf',
  synth_lead: '#ff9ecf',
  pluck: '#ff9ecf',
  guitar: '#ffcf7d',
  acoustic_guitar: '#ffcf7d',
  electric_guitar: '#ffcf7d',
  synth: '#b785ff',
  strings: '#7fe7c4',
  violin: '#7fe7c4',
  cello: '#7fe7c4',
  ambient: '#62c8a7',
  vocals: '#ff9ecf',
  fx: '#45d483',
  riser: '#45d483',
  impact: '#45d483',
  noise: '#45d483',
  other: '#9aa3b2',
  audio: '#8b5cf6',
  bansuri: '#ff9ecf',
  flute: '#ff9ecf',
  sitar: '#ffcf7d'
};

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

  if (candidate.version !== PROJECT_VERSION_VALUE) {
    throw new Error(`Unsupported project version "${String(candidate.version)}".`);
  }

  if (!Array.isArray(candidate.tracks)) {
    throw new Error('Project manifest is missing track data.');
  }

  return candidate as ProjectManifest;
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
        platform: 'darwin'
      };
    },
    async readAssetFile(_relativePath: string): Promise<Uint8Array> {
      throw new Error('Asset file access is unavailable in browser mode.');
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
    }
  },
  ai: {
    async interpretPrompt(_prompt: string, _project?: MusicProject): Promise<IpcResult<AIResponse | null>> {
      return createFallbackResult(
        'AI interpreter unavailable. Launch the Electron shell to use project actions.',
        null
      );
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
  }
};

function adaptElectronBridge(bridge: ElectronBridge): DesktopBridge {
  return {
    app: bridge.app,
    ai: bridge.ai,
    project: {
      ...bridge.project,
      exportProject: bridge.project.exportProject,
      onExportProgress: bridge.project.onExportProgress
    },
    menu: bridge.menu,
    exporter: bridge.exporter,
    audio: bridge.audio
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
