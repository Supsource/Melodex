export const PROJECT_VERSION = '1.0' as const;

export const IPC_CHANNELS = {
  appGetInfo: 'app:get-info',
  projectNew: 'project:new',
  projectOpen: 'project:open',
  projectSave: 'project:save',
  projectExportStems: 'project:export-stems',
  menuAction: 'menu:action'
} as const;

export type MenuAction =
  | 'project:new'
  | 'project:open'
  | 'project:save'
  | 'project:export-stems';

export type ChatRole = 'assistant' | 'user' | 'system';

export type TrackType =
  | 'drums'
  | 'bass'
  | 'piano'
  | 'synth'
  | 'strings'
  | 'vocals'
  | 'fx'
  | 'other';

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  color: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  midiData?: JsonValue;
  stemPath?: string;
}

export interface MusicProject {
  version: typeof PROJECT_VERSION;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  bpm: number;
  key: string;
  timeSignature: string;
  durationBars: number;
  tracks: Track[];
  metadata: Record<string, JsonValue>;
  filePath?: string;
}

export interface ProjectManifest {
  version: typeof PROJECT_VERSION;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  bpm: number;
  key: string;
  timeSignature: string;
  durationBars: number;
  tracks: Track[];
  metadata: Record<string, JsonValue>;
}

export interface IpcResult<T> {
  success: boolean;
  data: T;
  message: string;
  error?: string;
  cancelled?: boolean;
}

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
}

export interface AppInfo {
  name: string;
  version: string;
  platform: NodeJS.Platform;
}

export interface DesktopBridge {
  app: {
    getInfo: () => Promise<AppInfo>;
  };
  project: {
    newProject: () => Promise<IpcResult<MusicProject | null>>;
    openProject: () => Promise<IpcResult<MusicProject | null>>;
    saveProject: (project: MusicProject) => Promise<IpcResult<MusicProject | null>>;
    exportStems: (project: MusicProject) => Promise<IpcResult<null>>;
  };
  menu: {
    onAction: (listener: (action: MenuAction) => void) => () => void;
  };
}

declare global {
  interface Window {
    aiMusicOS: DesktopBridge;
  }
}

export {};
