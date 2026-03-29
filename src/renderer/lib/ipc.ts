import type {
  AIResponse,
  AppInfo,
  DesktopBridge,
  IpcResult,
  MenuAction,
  MusicProject
} from '@common/types';

function createFallbackResult<T>(message: string, data: T): IpcResult<T> {
  return {
    success: false,
    data,
    message
  };
}

const fallbackBridge: DesktopBridge = {
  app: {
    async getInfo(): Promise<AppInfo> {
      return {
        name: 'AI Music OS',
        version: 'dev',
        platform: 'darwin'
      };
    }
  },
  project: {
    async newProject(): Promise<IpcResult<MusicProject | null>> {
      return createFallbackResult(
        'Desktop bridge unavailable. Launch the Electron shell to use project actions.',
        null
      );
    },
    async openProject(): Promise<IpcResult<MusicProject | null>> {
      return createFallbackResult(
        'Desktop bridge unavailable. Launch the Electron shell to use project actions.',
        null
      );
    },
    async saveProject(_project: MusicProject): Promise<IpcResult<MusicProject | null>> {
      return createFallbackResult(
        'Desktop bridge unavailable. Launch the Electron shell to use project actions.',
        null
      );
    },
    async exportStems(_project: MusicProject): Promise<IpcResult<null>> {
      return createFallbackResult(
        'Desktop bridge unavailable. Launch the Electron shell to use project actions.',
        null
      );
    }
  },
  ai: {
    async interpretPrompt(_prompt: string, _project: MusicProject): Promise<IpcResult<AIResponse | null>> {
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
  }
};

export function getDesktopApi(): DesktopBridge {
  return typeof window !== 'undefined' && window.aiMusicOS ? window.aiMusicOS : fallbackBridge;
}
