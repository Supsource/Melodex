import type { AppInfo, DesktopBridge, IpcResult, MenuAction, ProjectSummary } from '@common/types';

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
    async newProject(): Promise<IpcResult<ProjectSummary | null>> {
      return createFallbackResult(
        'Desktop bridge unavailable. Launch the Electron shell to use project actions.',
        null
      );
    },
    async openProject(): Promise<IpcResult<ProjectSummary | null>> {
      return createFallbackResult(
        'Desktop bridge unavailable. Launch the Electron shell to use project actions.',
        null
      );
    },
    async saveProject(): Promise<IpcResult<ProjectSummary | null>> {
      return createFallbackResult(
        'Desktop bridge unavailable. Launch the Electron shell to use project actions.',
        null
      );
    },
    async exportStems(): Promise<IpcResult<null>> {
      return createFallbackResult(
        'Desktop bridge unavailable. Launch the Electron shell to use project actions.',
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

