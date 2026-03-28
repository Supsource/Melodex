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

export interface IpcResult<T> {
  success: boolean;
  data: T;
  message: string;
  error?: string;
  cancelled?: boolean;
}

export interface TrackSummary {
  id: string;
  name: string;
  kind: 'drums' | 'bass' | 'keys' | 'lead' | 'pad' | 'fx' | 'vocal' | 'other';
  muted: boolean;
  solo: boolean;
  volumeDb: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  tempo: number;
  key: string;
  timeSignature: string;
  trackCount: number;
  durationBars: number;
  updatedAt: string;
  filePath?: string;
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
    newProject: () => Promise<IpcResult<ProjectSummary | null>>;
    openProject: () => Promise<IpcResult<ProjectSummary | null>>;
    saveProject: () => Promise<IpcResult<ProjectSummary | null>>;
    exportStems: () => Promise<IpcResult<null>>;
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

